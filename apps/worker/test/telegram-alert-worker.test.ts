import { describe, expect, it, vi } from "vitest";
import { pageLikeEventWindows as webPageLikeEventWindows } from "../../web/features/reaction/domain/page-like-event.ts";
import {
  TelegramAlertWorker,
  validatedTelegramConfig,
  TelegramSendError,
  SupabaseTelegramAlertQueue,
  runTelegramAlertWorkerOnce,
  runTelegramCsWorkerOnce,
  renderTelegramAlertMessage,
  pageLikeEventWindows,
  type TelegramAlertBatch,
  type TelegramAlertQueue,
  type TelegramAlertSender,
} from "../src/telegram-alert-worker.js";
import { parseNotificationEnv } from "../src/notification-env.js";

const alerts: TelegramAlertBatch["alerts"] = [
  { kind: "member_joined", creator_name: null, live_title: null, actor_name: "제이", actor_email: "jay@example.com", winner_count: null, occurred_at: "2026-09-11T10:00:00.000Z" },
  { kind: "fan_joined", creator_name: "이퓨", live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-09-11T10:01:00.000Z" },
  { kind: "live_reserved", creator_name: "엘리나", live_title: "서울 팬미팅", actor_name: "민지", actor_email: "minji.long+fan@example.com", winner_count: null, occurred_at: "2026-09-11T10:02:00.000Z" },
  { kind: "live_attended", creator_name: "엘리나", live_title: "서울 팬미팅", actor_name: "솔", actor_email: "sol@example.com", winner_count: null, occurred_at: "2026-09-11T10:03:00.000Z" },
  { kind: "draw_published", creator_name: "엘리나", live_title: "서울 팬미팅", actor_name: "노출 금지", actor_email: "draw@example.com", winner_count: 5, occurred_at: "2026-09-11T10:04:00.000Z" },
];
const inquiryId = "8f34398c-0c7a-4de0-8ca8-4c6aa2c2de19";
const csAlerts: TelegramAlertBatch["alerts"] = [
  { kind: "cs_inquiry_created", creator_name: null, live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-09-11T10:05:00.000Z", inquiry_id: inquiryId, message_body: "문의 내용을 확인해 주세요." },
  { kind: "cs_user_replied", creator_name: null, live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-09-11T10:06:00.000Z", inquiry_id: inquiryId, message_body: "문의 내용을 확인해 주세요." },
];
const actorId = "8f34398c-0c7a-4de0-8ca8-4c6aa2c2de19";
const recipientId = "559fe228-ff92-4a85-a3e9-ad83d9e60f8b";
type DetailedKind = "fan_post_created" | "fan_post_commented" | "fan_post_liked" | "fan_lounge_posted" | "notice_commented" | "daily_checked_in" | "certification_approved" | "reaction_completed";
function detailedActivity(kind: DetailedKind, overrides: Record<string, unknown> = {}): TelegramAlertBatch["alerts"][number] {
  return {
    kind,
    creator_name: null,
    live_title: null,
    actor_name: "활동자",
    actor_email: "actor@example.com",
    winner_count: null,
    occurred_at: "2026-09-11T10:02:03.000Z",
    activity_context: null,
    activity_quantity: null,
    detail: {
      actor_id: actorId,
      recipient_id: recipientId,
      recipient_name: "받는 사람",
      creator_name: "크리에이터",
      context: "게시글 제목",
      body: "첫 줄\n둘째 줄",
      path: "/c/creator/community/01234567-1234-4234-8234-012345678901#comment-8f34398c-0c7a-4de0-8ca8-4c6aa2c2de19",
      result: "좋아요 3개",
      is_reply: false,
    },
    ...overrides,
  } as TelegramAlertBatch["alerts"][number];
}

describe("renderTelegramAlertMessage", () => {
  it("accepts up to 20 short alerts through the queue and renderer", async () => {
    const expanded = Array.from({ length: 20 }, () => alerts[4]!);
    const rpc = vi.fn().mockResolvedValue({ data: { batch_id: actorId, alerts: expanded }, error: null });
    const batch = await new SupabaseTelegramAlertQueue({ rpc }).claim("-1001234567890");
    expect(batch!.alerts).toHaveLength(20);
    expect(renderTelegramAlertMessage(batch!.alerts).length).toBeLessThanOrEqual(4000);
    expect(() => renderTelegramAlertMessage([...expanded, alerts[4]!])).toThrow("TELEGRAM_ALERT_INVALID_BATCH");
    rpc.mockResolvedValueOnce({ data: { batch_id: actorId, alerts: [...expanded, alerts[4]!] }, error: null });
    await expect(new SupabaseTelegramAlertQueue({ rpc }).claim("-1001234567890")).rejects.toThrow("TELEGRAM_ALERT_INVALID_BATCH");
  });
  it("keeps legacy count-only RSVP alerts compatible in a mixed batch", () => {
    const rsvp = { kind: "byus_day_rsvp_received" as const, creator_name: null, live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-10-02T00:00:00Z", activity_context: "누적 3명", activity_quantity: 3 };
    const message = renderTelegramAlertMessage([alerts[0]!, rsvp]);
    expect(message).toContain("• 신규 회원 가입");
    expect(message).toContain("• kyaa Day RSVP 접수\n  누적 3명\nhttps://kyaa.io/admin/byus-day-rsvps");
    expect(message).not.toMatch(/김별|010-|byeol@example/u);
  });
  it("shows each RSVP guest's Korean and English names alongside the cumulative count", async () => {
    const rsvp = { kind: "byus_day_rsvp_received" as const, creator_name: null, live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-10-02T00:00:00Z", activity_context: "김별 · Byeol Kim", activity_quantity: 3 };
    const rpc = vi.fn().mockResolvedValue({ data: { batch_id: "8f34398c-0c7a-4de0-8ca8-4c6aa2c2de19", alerts: [rsvp] }, error: null });
    const claimed = await new SupabaseTelegramAlertQueue({ rpc }).claim("-1001234567890");
    const message = renderTelegramAlertMessage([alerts[0]!, ...claimed!.alerts]);
    expect(message).toContain("• kyaa Day RSVP 접수\n  접수자: 김별 · Byeol Kim\n  누적 3명");
    expect(message).not.toMatch(/010-|byeol@example|900101/u);
  });
  it("preserves maximum-length RSVP names and removes line and direction controls", () => {
    const names = `${"가".repeat(80)} · ${"X".repeat(80)}`;
    const rsvp = { kind: "byus_day_rsvp_received" as const, creator_name: null, live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-10-02T00:00:00Z", activity_context: names + "\u202e\n", activity_quantity: 3 };
    const message = renderTelegramAlertMessage([rsvp]);
    expect(message).toContain(`  접수자: ${names}\n  누적 3명`);
    expect(message).not.toContain("\u202e");
    expect(renderTelegramAlertMessage(Array.from({ length: 5 }, () => rsvp)).length).toBeLessThanOrEqual(4000);
  });
  it("claims and renders RSVP affiliation and job title below the guest names", async () => {
    const rsvp = { kind: "byus_day_rsvp_received" as const, creator_name: null, live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-10-04T00:00:00Z", activity_context: "김별 · Byeol Kim", activity_quantity: 3, rsvp: { affiliation: "ByUs", occupation: "프로듀서" } };
    const rpc = vi.fn().mockResolvedValue({ data: { batch_id: "8f34398c-0c7a-4de0-8ca8-4c6aa2c2de19", alerts: [rsvp] }, error: null });
    const queue = new SupabaseTelegramAlertQueue({ rpc });
    const claimed = await queue.claim("-1001234567890");
    for (const companion of [alerts[0]!, detailedActivity("fan_post_created")]) {
      const message = renderTelegramAlertMessage([companion, ...claimed!.alerts]);
      expect(message).toContain("• kyaa Day RSVP 접수\n  접수자: 김별 · Byeol Kim\n  소속: ByUs\n  직책: 프로듀서\n  누적 3명\nhttps://kyaa.io/admin/byus-day-rsvps");
    }
    for (const invalid of [
      { ...rsvp, rsvp: { ...rsvp.rsvp, email: "private@example.com" } },
      { ...rsvp, rsvp: { affiliation: "ByUs" } },
      { ...rsvp, rsvp: { ...rsvp.rsvp, affiliation: "X".repeat(241) } },
      { ...rsvp, kind: "business_received" },
    ]) {
      rpc.mockResolvedValueOnce({ data: { batch_id: claimed!.batchId, alerts: [invalid] }, error: null });
      await expect(queue.claim("-1001234567890")).resolves.toMatchObject({ alerts: [], invalidPositions: [1] });
    }
  });
  it("sanitizes RSVP details and bounds five maximum-length messages", () => {
    const rsvp = { kind: "byus_day_rsvp_received" as const, creator_name: null, live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-10-04T00:00:00Z", activity_context: `${"가".repeat(80)} · ${"X".repeat(80)}`, activity_quantity: 3, rsvp: { affiliation: "소속\n\u202e회사", occupation: "직책\u2028\u2066대표" } };
    const message = renderTelegramAlertMessage([rsvp]);
    expect(message).toContain("  소속: 소속 회사\n  직책: 직책 대표");
    expect(message).not.toMatch(/[\u202e\u2028\u2066]/u);
    for (const value of ["가".repeat(120), "😀".repeat(120)]) {
      const longMessage = renderTelegramAlertMessage(Array.from({ length: 5 }, () => ({ ...rsvp, rsvp: { affiliation: value, occupation: value } })));
      expect(longMessage.length).toBeLessThanOrEqual(4000);
      expect(longMessage.match(/  소속: /gu)).toHaveLength(5);
      expect(longMessage.match(/  직책: /gu)).toHaveLength(5);
      expect(longMessage).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/u);
      if (value.length === 120) expect(longMessage).toContain(`  소속: ${value}\n  직책: ${value}`);
    }
  });
  it("shows an inquiry's type, company and excerpt with the admin link, and the mail warning reasons", () => {
    const base = { creator_name: null, live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-12-06T00:00:00Z", activity_quantity: null };
    const received = renderTelegramAlertMessage([{ ...base, kind: "business_received", activity_context: "파트너 협업 · Acme Studio · 안녕하세요 [이메일] 입니다.\u202e" }]);
    expect(received).toContain("• 새 문의 접수 · biz@kyaa.io 메일함 확인\n  파트너 협업 · Acme Studio · 안녕하세요 [이메일] 입니다.\n");
    expect(received).toContain("https://kyaa.io/admin/system");
    expect(received).not.toContain("\u202e");
    const bounced = renderTelegramAlertMessage([{ ...base, kind: "business_failed", activity_context: "메일 반송 · 팬 활동 · 12/05 03:04 접수" }]);
    expect(bounced).toContain("⚠️ 사업 문의 메일 전송 실패/결과 불명\n  메일 반송 · 팬 활동 · 12/05 03:04 접수\n");
    expect(bounced).toContain("https://kyaa.io/admin/system");
  });
  it("renders campaign visits without identities and validates the claim context", async () => {
    const campaign = { kind: "campaign_visited" as const, creator_name: null, live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-09-21T00:00:00Z", campaign_name: "Mirrorworld · 뱅크시 이벤트", campaign_channel: "mirrorworld" };
    const rpc = vi.fn().mockResolvedValue({ data: { batch_id: "8f34398c-0c7a-4de0-8ca8-4c6aa2c2de19", alerts: [campaign] }, error: null });
    const queue = new SupabaseTelegramAlertQueue({ rpc });
    const claimed = await queue.claim("-1001234567890");
    const message = renderTelegramAlertMessage(claimed!.alerts);
    expect(message).toContain("• 캠페인 링크로 새 방문\n  Mirrorworld · 뱅크시 이벤트\n  채널: mirrorworld · 브라우저 세션 1건\nhttps://kyaa.io/admin/campaigns");
    expect(message).not.toMatch(/닉네임|이메일/);
    for (const invalid of [{ ...campaign, campaign_name: undefined }, { ...campaign, actor_email: "private@example.com" }]) {
      rpc.mockResolvedValueOnce({ data: { batch_id: claimed!.batchId, alerts: [invalid] }, error: null });
      await expect(queue.claim("-1001234567890")).resolves.toMatchObject({ alerts: [], invalidPositions: [1] });
    }
  });
  it("shows each actor and full email while keeping draw results identity-free", () => {
    expect(renderTelegramAlertMessage(alerts)).toBe([
      "🎉 kyaa 주요 소식",
      "",
      "• 신규 회원 가입",
      "  제이",
      "  jay@example.com",
      "  유입: 직접 방문",
      "• 이퓨 팬 가입",
      "  닉네임 미설정",
      "  이메일 미등록",
      "• 엘리나 · 서울 팬미팅 예약",
      "  민지",
      "  minji.long+fan@example.com",
      "• 엘리나 · 서울 팬미팅 출석",
      "  솔",
      "  sol@example.com",
      "• 엘리나 · 서울 팬미팅 추첨 결과 공개 · 당첨 5명",
      "",
      "관리자에서 확인하기",
      "https://kyaa.io/admin",
    ].join("\n"));
    expect(renderTelegramAlertMessage(alerts)).not.toContain("draw@example.com");
  });

  it("does not merge distinct actors in the same event context", () => {
    const sameContext = [
      { ...alerts[1]!, actor_name: "하나", actor_email: "hana@example.com" },
      { ...alerts[1]!, actor_name: "둘", actor_email: "dul@example.com" },
    ];
    const message = renderTelegramAlertMessage(sameContext);
    expect(message).toContain("하나\n  hana@example.com");
    expect(message).toContain("둘\n  dul@example.com");
    expect(message.match(/• 이퓨 팬 가입/gu)).toHaveLength(2);
  });

  it("renders CS creation and follow-up with the approved message body and validated inquiry URL", () => {
    const message = renderTelegramAlertMessage(csAlerts.map((alert) => ({
      ...alert,
      subject: "Private subject",
      body: "Private inquiry body",
      requester_name: "Private requester",
      requester_email: "name@example.com",
    })));
    expect(message).toBe([
      "🎉 kyaa 주요 소식",
      "",
      "• 새 CS 문의 접수",
      "내용: 문의 내용을 확인해 주세요.",
      `https://kyaa.io/admin/inquiries/${inquiryId}`,
      "• CS 문의에 새 메시지",
      "내용: 문의 내용을 확인해 주세요.",
      `https://kyaa.io/admin/inquiries/${inquiryId}`,
      "",
      "관리자에서 확인하기",
      "https://kyaa.io/admin",
    ].join("\n"));
    expect(message).not.toMatch(/Private|name@example\.com/u);
  });

  it("bounds five long CS bodies including astral characters and control characters", () => {
    const message = renderTelegramAlertMessage(Array.from({ length: 5 }, () => ({
      ...csAlerts[0]!, message_body: "확인\n\u202e" + "😀".repeat(3995),
    })));
    expect(message.length).toBeLessThanOrEqual(4000);
    expect(message.match(/…/gu)).toHaveLength(5);
    expect(message).not.toContain("\u202e");
    expect(message).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/u);
    expect(message.match(new RegExp(inquiryId, "g"))).toHaveLength(5);
  });

  it("preserves existing event rendering in a mixed CS batch", () => {
    const message = renderTelegramAlertMessage([alerts[0]!, csAlerts[0]!, alerts[4]!]);
    expect(message).toContain("• 신규 회원 가입\n  제이\n  jay@example.com");
    expect(message).toContain(`• 새 CS 문의 접수\n내용: 문의 내용을 확인해 주세요.\nhttps://kyaa.io/admin/inquiries/${inquiryId}`);
    expect(message).toContain("• 엘리나 · 서울 팬미팅 추첨 결과 공개 · 당첨 5명");
    expect(message).not.toContain("draw@example.com");
  });

  it("sanitizes five maximum-length identity messages and rejects oversized text", () => {
    const malicious = Array.from({ length: 5 }, (_, index) => ({
      kind: "live_reserved" as const,
      creator_name: `크리에이터\n${"가".repeat(100)}${index}`,
      live_title: `라이브\u202e${"나".repeat(160)}`,
      actor_name: `닉네임\n${"다".repeat(100)}${index}`,
      actor_email: `person${index}\u202e${"e".repeat(400)}@example.com`,
      winner_count: null,
      occurred_at: "2026-09-11T10:00:00.000Z",
      user_id: "private-user-id",
      wallet_address: "0xprivate",
      answer: "private-answer",
    }));
    const message = renderTelegramAlertMessage(malicious);
    expect(message.length).toBeLessThanOrEqual(4000);
    expect(message).not.toMatch(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u);
    expect(message).not.toContain("크리에이터\n");
    expect(message).not.toContain("닉네임\n");
    expect(message).not.toContain("private-");
    expect(message).not.toContain("0xprivate");
    expect(message).toContain("https://kyaa.io/admin");
    expect(() => renderTelegramAlertMessage([...malicious, ...malicious])).toThrow("TELEGRAM_ALERT_INVALID_BATCH");
  });

  it.each([
    ["fan_post_created", false, "팬 게시글 작성"],
    ["fan_post_commented", true, "팬 게시글 답글 작성"],
    ["fan_post_liked", false, "팬 게시글 좋아요"],
    ["fan_lounge_posted", false, "응원글 작성"],
    ["fan_lounge_posted", true, "응원글 답글 작성"],
    ["notice_commented", false, "공지 댓글 작성"],
    ["daily_checked_in", false, "일일 출석 체크"],
  ] as const)("renders %s with its Korean label", (kind, isReply, label) => {
    const alert = detailedActivity(kind);
    alert.detail!.is_reply = isReply;
    expect(renderTelegramAlertMessage([alert])).toContain(`• ${label}`);
  });

  it("renders who-to-whom details, full email, multiline Unicode body, KST time, and canonical link", () => {
    const email = `${"e".repeat(308)}@example.com`;
    const body = `${"😀\n".repeat(499)}끝끝`;
    const alert = detailedActivity("fan_post_commented", { actor_email: email });
    Object.assign(alert.detail!, {
      recipient_name: "😀".repeat(48),
      creator_name: "😀".repeat(120),
      context: "😀".repeat(160),
      body,
      path: `/${"p".repeat(499)}`,
      result: "😀".repeat(160),
    });
    const message = renderTelegramAlertMessage([alert]);
    expect(message).toContain(`활동자: 활동자 · ${email}`);
    expect(message).toContain(`활동자 ID: ${actorId}`);
    expect(message).toContain(`대상 ID: ${recipientId}`);
    expect(message).toContain(`내용:\n${body.split("\n").map((line) => `│${line}`).join("\n")}`);
    expect(message).toContain("시각: 2026-09-11 19:02:03 KST");
    expect(message).toContain(`https://kyaa.io${alert.detail!.path}`);
    expect(message).not.toContain("본문 일부 생략");
    expect(message.length).toBeLessThanOrEqual(4000);
  });

  it("truncates a 5000-codepoint post preview within the actual Telegram limit", () => {
    const alert = detailedActivity("fan_post_created");
    alert.detail!.body = "😀".repeat(5000);
    const message = renderTelegramAlertMessage([alert]);
    expect(message.length).toBeLessThanOrEqual(4000);
    expect(message).toContain("… (본문 일부 생략)");
    expect(message).toContain(`https://kyaa.io${alert.detail!.path}`);
    expect(message).not.toMatch(/[\ud800-\udbff](?![\udc00-\udfff])/u);
  });

  it("renders a Telegram certification reviewer without inventing an app identity", () => {
    const alert = detailedActivity("certification_approved", { actor_name: "ByUs 운영자", actor_email: null });
    Object.assign(alert.detail!, {
      actor_id: null,
      telegram_actor_id: "12345678901234567890",
      telegram_username: "byus_ops",
      context: "팬 인증 신청",
      result: "팬 인증 승인",
    });
    const message = renderTelegramAlertMessage([alert]);
    expect(message).toContain("활동자: ByUs 운영자 · @byus_ops");
    expect(message).toContain("Telegram ID: 12345678901234567890");
    expect(message).toContain("대상 내용: 팬 인증 신청");
    expect(message).toContain(`대상 ID: ${recipientId}`);
    expect(message).not.toMatch(/이메일 미등록|활동자 ID:/u);
  });

  it.each([
    ["/x-opening-1116", "X 이벤트 참여"],
    ["/x-mission-1113", "X 이벤트 참여"],
    ["/elina", "팬 리액션 완료"],
    ["/x-openings", "팬 리액션 완료"],
  ])("titles a reaction on %s as %s", (path, title) => {
    const alert = detailedActivity("reaction_completed", {
      detail: { ...detailedActivity("reaction_completed").detail, path, result: "팬 리액션 완료" },
    });
    expect(renderTelegramAlertMessage([alert])).toContain(`• ${title}\n`);
  });

  it.each([
    ["/elina", "2026-11-17T01:00:00.000Z", "엘리나", "엘리나 이벤트 참여"],
    ["/elina", "2026-11-17T15:00:00.000Z", "엘리나", "엘리나 이벤트 참여"],
    ["/elina", "2026-11-23T14:59:59.000Z", "엘리나", "엘리나 이벤트 참여"],
    ["/elina", "2026-11-23T15:00:00.000Z", "엘리나", "팬 리액션 완료"],
    ["/elina", "2026-11-16T14:59:59.000Z", "엘리나", "팬 리액션 완료"],
    ["/elina", "2026-11-17T01:00:00.000Z", null, "크리에이터 이벤트 참여"],
    ["/changha", "2026-11-17T01:00:00.000Z", "창하", "팬 리액션 완료"],
    ["/changha", "2026-11-18T01:00:00.000Z", "창하", "창하 이벤트 참여"],
    ["/changha", "2026-11-19T01:00:00.000Z", "창하", "창하 이벤트 참여"],
    ["/changha", "2026-11-23T15:00:00.000Z", "창하", "팬 리액션 완료"],
    ["/changha", "2026-11-22T01:00:00.000Z", "창하", "창하 이벤트 참여"],
    ["/yuna", "2026-11-17T01:00:00.000Z", "유나", "팬 리액션 완료"],
    ["/yuna", "2026-11-21T01:00:00.000Z", "유나", "유나 이벤트 참여"],
    ["/x-opening-1116", "2026-11-17T01:00:00.000Z", "엘리나", "X 이벤트 참여"],
    ["/elina/community", "2026-11-17T01:00:00.000Z", "엘리나", "팬 리액션 완료"],
  ])("titles a reaction on %s at %s (%s) as %s", (path, occurredAt, creatorName, title) => {
    const base = detailedActivity("reaction_completed").detail;
    const alert = detailedActivity("reaction_completed", {
      occurred_at: occurredAt,
      detail: { ...base, path, creator_name: creatorName, result: "팬 리액션 완료" },
    });
    expect(renderTelegramAlertMessage([alert])).toContain(`• ${title}\n`);
  });

  it("keeps the worker page-like event windows identical to the web definition", () => {
    const web = Object.values(webPageLikeEventWindows).map(({ slug, from, to }) => ({ slug, from, to }));
    expect(pageLikeEventWindows.map(({ slug, from, to }) => ({ slug, from, to }))).toEqual(web);
  });

  it("keeps other kinds' titles on an X event path", () => {
    const alert = detailedActivity("daily_checked_in", {
      detail: { ...detailedActivity("daily_checked_in").detail, path: "/x-opening-1116" },
    });
    expect(renderTelegramAlertMessage([alert])).toContain("• 일일 출석 체크\n");
  });
});

function queue(batch: TelegramAlertBatch | null): TelegramAlertQueue & {
  claim: ReturnType<typeof vi.fn>;
  begin: ReturnType<typeof vi.fn>;
  finish: ReturnType<typeof vi.fn>;
  rejectRows: ReturnType<typeof vi.fn>;
} {
  return {
    claim: vi.fn().mockResolvedValue(batch),
    begin: vi.fn().mockResolvedValue(true),
    rejectRows: vi.fn().mockResolvedValue(true),
    finish: vi.fn().mockResolvedValue(undefined),
  };
}

describe("TelegramAlertWorker", () => {
  const batch: TelegramAlertBatch = { batchId: "559fe228-ff92-4a85-a3e9-ad83d9e60f8b", alerts: alerts.slice(0, 2) };

  it("drains 45 events in three messages without resending a batch", async () => {
    const q = queue(null);
    for (const [index, count] of [20, 20, 5].entries()) {
      q.claim.mockResolvedValueOnce({ batchId: `batch-${index}`, alerts: Array.from({ length: count }, () => alerts[0]) });
    }
    const sender = { sendText: vi.fn().mockResolvedValue(42n) };
    await expect(new TelegramAlertWorker(q, sender, "-1001234567890").runOnce()).resolves.toBe(45);
    expect(sender.sendText).toHaveBeenCalledTimes(3);
    expect(q.finish).toHaveBeenCalledTimes(3);
  }, 15_000);

  it("claims, begins, sends, and acknowledges a batch exactly once", async () => {
    const q = queue(batch);
    const sender: TelegramAlertSender = { sendText: vi.fn().mockResolvedValue(42n) };
    await expect(new TelegramAlertWorker(q, sender, "-1001234567890").runOnce()).resolves.toBe(2);
    expect(q.claim).toHaveBeenCalledWith("-1001234567890");
    expect(q.begin).toHaveBeenCalledExactlyOnceWith(batch.batchId, "-1001234567890");
    expect(sender.sendText).toHaveBeenCalledTimes(1);
    expect(q.finish).toHaveBeenCalledExactlyOnceWith(batch.batchId, "sent", 42n, null);
  });

  it("does not send or acknowledge when the begin CAS loses", async () => {
    const q = queue(batch);
    q.begin.mockResolvedValue(false);
    const sender: TelegramAlertSender = { sendText: vi.fn() };
    await expect(new TelegramAlertWorker(q, sender, "-1001234567890").runOnce()).resolves.toBe(0);
    expect(sender.sendText).not.toHaveBeenCalled();
    expect(q.finish).not.toHaveBeenCalled();
  });

  it("does not send when the queue has no events", async () => {
    const q = queue(null);
    const sender: TelegramAlertSender = { sendText: vi.fn() };
    await expect(new TelegramAlertWorker(q, sender, "-1001234567890").runOnce()).resolves.toBe(0);
    expect(sender.sendText).not.toHaveBeenCalled();
    expect(q.begin).not.toHaveBeenCalled();
    expect(q.finish).not.toHaveBeenCalled();
  });

  it("records an unknown send and never resends it", async () => {
    const q = queue(batch);
    const sender: TelegramAlertSender = { sendText: vi.fn().mockRejectedValue(new Error("provider detail")) };
    const worker = new TelegramAlertWorker(q, sender, "-1001234567890");
    await expect(worker.runOnce()).resolves.toBe(0);
    expect(sender.sendText).toHaveBeenCalledTimes(1);
    expect(q.finish).toHaveBeenCalledExactlyOnceWith(batch.batchId, "unknown", null, null);
  });

  it("records throttling with bounded retry metadata", async () => {
    const q = queue(batch);
    const sender: TelegramAlertSender = { sendText: vi.fn().mockRejectedValue(new TelegramSendError("throttled", 86400)) };
    await expect(new TelegramAlertWorker(q, sender, "-1001234567890").runOnce()).resolves.toBe(0);
    expect(q.finish).toHaveBeenCalledExactlyOnceWith(batch.batchId, "throttled", null, 86400);
  });

  it("does not send again when the sent acknowledgement fails", async () => {
    const q = queue(batch);
    q.finish.mockRejectedValue(new Error("database unavailable"));
    const sender: TelegramAlertSender = { sendText: vi.fn().mockResolvedValue(42n) };
    await expect(new TelegramAlertWorker(q, sender, "-1001234567890").runOnce()).rejects.toThrow("database unavailable");
    expect(sender.sendText).toHaveBeenCalledTimes(1);
  });

  it("renders before begin and never begins or sends an invalid detailed batch", async () => {
    const invalid = detailedActivity("fan_post_created");
    invalid.detail!.path = "//evil.example/spoof";
    const q = queue({ batchId: batch.batchId, alerts: [invalid] });
    const sender: TelegramAlertSender = { sendText: vi.fn() };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(new TelegramAlertWorker(q, sender, "-1001234567890").runOnce()).resolves.toBe(0);
    expect(q.rejectRows).toHaveBeenCalledExactlyOnceWith(batch.batchId, "-1001234567890", [1]);
    expect(q.begin).not.toHaveBeenCalled();
    expect(sender.sendText).not.toHaveBeenCalled();
    expect(q.finish).not.toHaveBeenCalled();
    log.mockRestore();
  });

  describe("a stuck row in the batch (content_report_created, 2026-11-15)", () => {
    const reportId = "0f5bd1f0-6a0e-4c52-9d3b-1d8c2a3a9a11";
    // Same shape the claim function builds for a content_reports trigger row (no detail reference).
    const report = {
      kind: "content_report_created", creator_name: null, live_title: null, actor_name: null, actor_email: null,
      winner_count: null, occurred_at: "2026-11-15T12:26:37.000Z",
      activity_context: `팬 게시글 · 신고 ${reportId}`, activity_quantity: null,
    } as unknown as TelegramAlertBatch["alerts"][number];
    const unknownKind = { ...report, kind: "future_kind_nobody_handles" };
    const liked = detailedActivity("fan_post_liked");
    const chat = "-1001234567890";
    const id = "559fe228-ff92-4a85-a3e9-ad83d9e60f8b";

    it("renders a content report with its admin link and no personal data", () => {
      const text = renderTelegramAlertMessage([report]);
      expect(text).toContain(`• 콘텐츠 신고 접수\n  팬 게시글 · 신고 ${reportId}\nhttps://kyaa.io/admin/content-reports`);
    });

    it("sends the report together with the other rows", async () => {
      const q = queue({ batchId: id, alerts: [report, liked] });
      const sender: TelegramAlertSender = { sendText: vi.fn().mockResolvedValue(7n) };
      await expect(new TelegramAlertWorker(q, sender, chat).runOnce()).resolves.toBe(2);
      expect(q.rejectRows).not.toHaveBeenCalled();
      expect(vi.mocked(sender.sendText).mock.calls[0]![0]).toContain("콘텐츠 신고 접수");
    });

    it("closes only the unrenderable row, sends the rest, and logs a code without content", async () => {
      let claims = 0;
      const rpc = vi.fn(async (name: string, _args?: Record<string, unknown>) => ({
        data: name.startsWith("claim_") ? (claims++ === 0 ? { batch_id: id, alerts: [unknownKind, report, liked] } : null) : true,
        error: null,
      }));
      const sender: TelegramAlertSender = { sendText: vi.fn().mockResolvedValue(7n) };
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        await expect(new TelegramAlertWorker(new SupabaseTelegramAlertQueue({ rpc }), sender, chat).runOnce()).resolves.toBe(2);
        expect(rpc.mock.calls.map((call) => call[0])).toEqual([
          "claim_telegram_alert_batch_with_signup_source", "reject_telegram_alert_rows",
          "begin_telegram_alert_send", "finish_telegram_alert_batch", "claim_telegram_alert_batch_with_signup_source",
        ]);
        expect(rpc.mock.calls[1]![1]).toEqual({ p_batch_id: id, p_chat_id: chat, p_positions: [1] });
        expect(rpc.mock.calls[3]![1]).toMatchObject({ p_outcome: "sent" });
        const text = vi.mocked(sender.sendText).mock.calls[0]![0];
        expect(text).toContain("콘텐츠 신고 접수");
        expect(text).toContain("팬 게시글 좋아요");
        expect(text).not.toContain("future_kind");
        const entry = JSON.parse(log.mock.calls[0]![0] as string);
        expect(entry).toEqual({ event: "TELEGRAM_ALERT_INVALID_ROW", batchId: id, count: 1, positions: [1] });
      } finally { log.mockRestore(); }
    });

    it("closes a row that validates but cannot render, using its original position", async () => {
      const badPath = detailedActivity("fan_post_created");
      badPath.detail!.path = "//evil.example/spoof";
      const q = queue({ batchId: id, alerts: [liked, badPath], invalidPositions: [1] });
      const sender: TelegramAlertSender = { sendText: vi.fn().mockResolvedValue(7n) };
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        await expect(new TelegramAlertWorker(q, sender, chat).runOnce()).resolves.toBe(1);
        // alerts[] = positions 2 and 3 of the claim; the unrenderable one is position 3.
        expect(q.rejectRows).toHaveBeenCalledExactlyOnceWith(id, chat, [1, 3]);
        expect(sender.sendText).toHaveBeenCalledTimes(1);
      } finally { log.mockRestore(); }
    });

    it("does not send when the batch lease was lost while closing rows", async () => {
      const q = queue({ batchId: id, alerts: [liked], invalidPositions: [2] });
      q.rejectRows.mockResolvedValue(false);
      const sender: TelegramAlertSender = { sendText: vi.fn() };
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        await expect(new TelegramAlertWorker(q, sender, chat).runOnce()).resolves.toBe(0);
        expect(q.begin).not.toHaveBeenCalled();
        expect(sender.sendText).not.toHaveBeenCalled();
      } finally { log.mockRestore(); }
    });

    it("keeps the same row from being claimed again: a closed batch is not retried in the same tick", async () => {
      const q = queue({ batchId: id, alerts: [], invalidPositions: [1] });
      const sender: TelegramAlertSender = { sendText: vi.fn() };
      const log = vi.spyOn(console, "error").mockImplementation(() => {});
      try {
        await expect(new TelegramAlertWorker(q, sender, chat).runOnce()).resolves.toBe(0);
        expect(q.claim).toHaveBeenCalledTimes(1);
        expect(q.rejectRows).toHaveBeenCalledExactlyOnceWith(id, chat, [1]);
      } finally { log.mockRestore(); }
    });

    it("surfaces the error code when every row renders alone but the batch cannot", async () => {
      const q = queue({ batchId: id, alerts: Array.from({ length: 20 }, () => ({ ...liked, detail: { ...liked.detail!, body: "가".repeat(10_000) } })) as never });
      const sender: TelegramAlertSender = { sendText: vi.fn() };
      await expect(new TelegramAlertWorker(q, sender, chat).runOnce()).rejects.toThrow("TELEGRAM_ALERT_INVALID_BATCH");
      expect(q.rejectRows).not.toHaveBeenCalled();
    });

    it("uses the customer-inquiry RPC for the CS room", async () => {
      const rpc = vi.fn().mockResolvedValue({ data: true, error: null });
      await expect(new SupabaseTelegramAlertQueue({ rpc }, true).rejectRows(id, chat, [2, 1])).resolves.toBe(true);
      expect(rpc).toHaveBeenCalledWith("reject_telegram_cs_alert_rows", { p_batch_id: id, p_chat_id: chat, p_positions: [2, 1] });
    });
  });
});

describe("Telegram alert runtime configuration", () => {
  const source = {
    NOTIFICATION_WORKER_ID: "telegram-test",
    SUPABASE_URL: "https://gmrykvmtmuaeswpajteq.supabase.co",
    SUPABASE_SERVICE_ROLE_KEY: "s".repeat(48),
    WEB_PUSH_VAPID_SUBJECT: "mailto:ops@byus.kr",
    WEB_PUSH_VAPID_PUBLIC_KEY: "a".repeat(88),
    WEB_PUSH_VAPID_PRIVATE_KEY: "b".repeat(43),
    NOTIFICATION_EXTERNAL_ENVIRONMENT: "prod",
  };

  it.each([undefined, `987654321:${"B".repeat(35)}`])("isolates the optional alert-only bot %s from shared credentials", async (replacement) => {
    const original = `123456789:${"A".repeat(35)}`;
    const env = parseNotificationEnv({ ...source, TELEGRAM_ALERT_MODE: "enabled",
      TELEGRAM_BOT_TOKEN: original, TELEGRAM_ALERT_BOT_TOKEN: replacement,
      TELEGRAM_CS_BOT_TOKEN: original, TELEGRAM_CHAT_ID: "-1001234567890" });
    const q = queue({ batchId: actorId, alerts: alerts.slice(0, 1) });
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true, result: { message_id: 123 } })));
    vi.stubGlobal("fetch", fetcher);
    try {
      await expect(runTelegramAlertWorkerOnce(env, { queue: q, refreshLiveStarts: async () => {} })).resolves.toBe(1);
      expect(fetcher.mock.calls[0]![0]).toBe(`https://api.telegram.org/bot${replacement ?? original}/sendMessage`);
      expect(validatedTelegramConfig(env)?.token).toBe(original);
      expect(env.telegram.csToken).toBe(original);
    } finally { vi.unstubAllGlobals(); }
  });

  it("is completely dormant when Telegram mode is absent or disabled", async () => {
    await expect(runTelegramAlertWorkerOnce(parseNotificationEnv(source))).resolves.toBe(0);
    await expect(runTelegramAlertWorkerOnce(parseNotificationEnv({
      ...source,
      TELEGRAM_ALERT_MODE: "disabled",
      TELEGRAM_BOT_TOKEN: "invalid",
      TELEGRAM_CHAT_ID: "invalid",
    }))).resolves.toBe(0);
  });

  it.each([
    [{ TELEGRAM_ALERT_MODE: "invalid" }, "invalid mode"],
    [{ TELEGRAM_ALERT_MODE: "enabled", TELEGRAM_BOT_TOKEN: `123456789:${"A".repeat(35)}`, TELEGRAM_ALERT_BOT_TOKEN: "", TELEGRAM_CHAT_ID: "-1001234567890" }, "empty alert override"],
    [{ TELEGRAM_ALERT_MODE: "enabled", TELEGRAM_BOT_TOKEN: "invalid", TELEGRAM_CHAT_ID: "-1001234567890" }, "invalid token"],
    [{ TELEGRAM_ALERT_MODE: "enabled", TELEGRAM_BOT_TOKEN: `123456789:${"A".repeat(35)}`, TELEGRAM_CHAT_ID: "1234567890" }, "non-group chat"],
    [{ TELEGRAM_ALERT_MODE: "enabled", TELEGRAM_BOT_TOKEN: `123456789:${"A".repeat(35)}`, TELEGRAM_CHAT_ID: "-1001234567890", NOTIFICATION_EXTERNAL_ENVIRONMENT: "dev" }, "non-production environment"],
    [{ TELEGRAM_ALERT_MODE: "enabled", TELEGRAM_BOT_TOKEN: `123456789:${"A".repeat(35)}`, TELEGRAM_CHAT_ID: "-1001234567890", SUPABASE_URL: "https://other.supabase.co" }, "non-production database"],
  ])("rejects %s only when the Telegram branch runs", async (overrides, _label) => {
    const env = parseNotificationEnv({ ...source, ...overrides });
    await expect(runTelegramAlertWorkerOnce(env)).rejects.toThrow("TELEGRAM_ALERT_CONFIG_INVALID");
  });
});

describe("SupabaseTelegramAlertQueue", () => {
  it("uses the exact claim, begin, and finish RPC contracts", async () => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: { batch_id: "559fe228-ff92-4a85-a3e9-ad83d9e60f8b", alerts: alerts.slice(0, 1) }, error: null })
      .mockResolvedValueOnce({ data: true, error: null })
      .mockResolvedValueOnce({ data: true, error: null });
    const q = new SupabaseTelegramAlertQueue({ rpc });
    const claimed = await q.claim("-1001234567890");
    expect(claimed?.alerts).toHaveLength(1);
    await expect(q.begin(claimed!.batchId, "-1001234567890")).resolves.toBe(true);
    await q.finish(claimed!.batchId, "sent", 321n, null);
    expect(rpc.mock.calls).toEqual([
      ["claim_telegram_alert_batch_with_signup_source", { p_chat_id: "-1001234567890" }],
      ["begin_telegram_alert_send", { p_batch_id: claimed!.batchId, p_chat_id: "-1001234567890" }],
      ["finish_telegram_alert_batch", { p_batch_id: claimed!.batchId, p_outcome: "sent", p_provider_message_id: 321, p_retry_after: null }],
    ]);
  });

  it.each([
    ["missing CS message body", { ...csAlerts[0], message_body: undefined }],
    ["message body on an existing kind", { ...alerts[0], message_body: "not allowed" }],
    ["missing CS inquiry id", { ...csAlerts[0], inquiry_id: undefined }],
    ["invalid CS inquiry id", { ...csAlerts[0], inquiry_id: "https://evil.example/admin/inquiries/private" }],
    ["inquiry id on an existing kind", { ...alerts[0], inquiry_id: inquiryId }],
    ["private content on a CS event", { ...csAlerts[0], actor_name: "Private Person", actor_email: "name@example.com", subject: "Private subject", body: "Private body" }],
  ])("rejects %s before sending", async (_label, alert) => {
    const rpc = vi.fn()
      .mockResolvedValueOnce({ data: { batch_id: "559fe228-ff92-4a85-a3e9-ad83d9e60f8b", alerts: [alert] }, error: null })
      .mockResolvedValue({ data: true, error: null });
    const sender: TelegramAlertSender = { sendText: vi.fn() };
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const worker = new TelegramAlertWorker(
      new SupabaseTelegramAlertQueue({ rpc }),
      sender,
      "-1001234567890",
    );
    await expect(worker.runOnce()).resolves.toBe(0);
    expect(rpc.mock.calls.map((call) => call[0])).toEqual(["claim_telegram_alert_batch_with_signup_source", "reject_telegram_alert_rows"]);
    expect(rpc.mock.calls[1]?.[1]).toMatchObject({ p_positions: [1] });
    expect(sender.sendText).not.toHaveBeenCalled();
    log.mockRestore();
  });

  it("rejects unexpected private fields from a claimed snapshot", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: {
        batch_id: "559fe228-ff92-4a85-a3e9-ad83d9e60f8b",
        alerts: [{ ...alerts[0], user_id: "private-user-id" }],
      },
      error: null,
    });
    await expect(new SupabaseTelegramAlertQueue({ rpc }).claim("-1001234567890"))
      .resolves.toMatchObject({ alerts: [], invalidPositions: [1] });
  });

  it.each([
    ["extra detail key", (() => { const alert = detailedActivity("fan_post_created"); return { ...alert, detail: { ...alert.detail, extra: "private" } }; })()],
    ["missing detail key", (() => { const alert = detailedActivity("fan_post_created"); const { result: _, ...detail } = alert.detail!; return { ...alert, detail }; })()],
    ["external-looking path", (() => { const alert = detailedActivity("fan_post_created"); return { ...alert, detail: { ...alert.detail, path: "//evil.example/post" } }; })()],
    ["control character in path", (() => { const alert = detailedActivity("fan_post_created"); return { ...alert, detail: { ...alert.detail, path: "/c/safe\nhttps://evil.example" } }; })()],
  ])("rejects %s in strict detail payloads", async (_label, alert) => {
    const rpc = vi.fn().mockResolvedValue({
      data: { batch_id: "559fe228-ff92-4a85-a3e9-ad83d9e60f8b", alerts: [alert] },
      error: null,
    });
    await expect(new SupabaseTelegramAlertQueue({ rpc }).claim("-1001234567890"))
      .resolves.toMatchObject({ alerts: [], invalidPositions: [1] });
  });

  it.each([
    ["missing reviewer identity", (() => { const alert = detailedActivity("certification_approved", { actor_name: "운영자", actor_email: null }); return { ...alert, detail: { ...alert.detail, actor_id: null } }; })()],
    ["both reviewer identities", (() => { const alert = detailedActivity("certification_approved"); return { ...alert, detail: { ...alert.detail, telegram_actor_id: "12345", telegram_username: null } }; })()],
    ["Telegram identity on another kind", (() => { const alert = detailedActivity("fan_post_created", { actor_email: null }); return { ...alert, detail: { ...alert.detail, actor_id: null, telegram_actor_id: "12345", telegram_username: null } }; })()],
  ])("rejects %s", async (_label, alert) => {
    const rpc = vi.fn().mockResolvedValue({
      data: { batch_id: "559fe228-ff92-4a85-a3e9-ad83d9e60f8b", alerts: [alert] },
      error: null,
    });
    await expect(new SupabaseTelegramAlertQueue({ rpc }).claim("-1001234567890"))
      .resolves.toMatchObject({ alerts: [], invalidPositions: [1] });
  });

  it("sanitizes rejected RPC errors", async () => {
    const rpc = vi.fn().mockRejectedValue(new Error("database host and secret details"));
    const error = await new SupabaseTelegramAlertQueue({ rpc }).claim("-1001234567890").catch((value: unknown) => value);
    expect(String(error)).toBe("Error: TELEGRAM_ALERT_QUEUE_UNAVAILABLE");
  });
});

describe("major activity notifications", () => {
  const activity = { kind: "raffle_entered" as const, creator_name: null, live_title: null, actor_name: null, actor_email: null, winner_count: null, occurred_at: "2026-09-21T00:00:00Z", activity_context: "뱅크시\u202e\n전시", activity_quantity: 3 };
  it("renders bounded anonymous activities and rejects identity contamination", async () => {
    expect(renderTelegramAlertMessage([activity])).toContain("사용 응모권 3장");
    expect(renderTelegramAlertMessage([activity])).not.toContain("\u202e");
    expect(renderTelegramAlertMessage(Array.from({ length: 5 }, () => ({ ...activity, activity_context: "😀".repeat(160) })) ).length).toBeLessThanOrEqual(4000);
    expect(() => renderTelegramAlertMessage([{ ...activity, actor_email: "private@example.com" }])).toThrow();
    expect(() => renderTelegramAlertMessage([{ ...activity, message_body: "private proof" }])).toThrow();
    const q = new SupabaseTelegramAlertQueue({ rpc: vi.fn().mockResolvedValue({ error: null, data: { batch_id: "01234567-1234-4234-8234-012345678901", alerts: [activity] } }) });
    expect((await q.claim("-1001234567890"))?.alerts[0]?.kind).toBe("raffle_entered");
  });
});

it("keeps the production Telegram guard when using AWS-only REST and private storage",()=>{
 const source={NOTIFICATION_WORKER_ID:"telegram-aws",NOTIFICATION_EXTERNAL_ENVIRONMENT:"prod",BYUS_DATA_ENVIRONMENT:"production",POSTGREST_URL:"https://data.kyaa.io",POSTGREST_SERVICE_TOKEN:"t".repeat(48),AWS_STORAGE_ENABLED:"true",AWS_REGION:"ap-northeast-2",S3_PRIVATE_BUCKET:"private-assets",WEB_PUSH_VAPID_SUBJECT:"mailto:ops@byus.kr",WEB_PUSH_VAPID_PUBLIC_KEY:"a".repeat(88),WEB_PUSH_VAPID_PRIVATE_KEY:"b".repeat(43),TELEGRAM_ALERT_MODE:"enabled",TELEGRAM_BOT_TOKEN:`123456789:${"A".repeat(35)}`,TELEGRAM_CHAT_ID:"-1001234567890"};
 const env=parseNotificationEnv(source);expect(validatedTelegramConfig(env)).toEqual({token:source.TELEGRAM_BOT_TOKEN,chatId:source.TELEGRAM_CHAT_ID});
 expect(()=>validatedTelegramConfig({...env,BYUS_DATA_ENVIRONMENT:"development"})).toThrow("TELEGRAM_ALERT_CONFIG_INVALID");
 expect(()=>validatedTelegramConfig({...env,POSTGREST_URL:"https://data.dev.kyaa.io"})).toThrow("TELEGRAM_ALERT_CONFIG_INVALID");
});

describe("independent customer inquiry destination", () => {
  it("uses only CS RPCs while retaining outcome semantics", async () => {
    const rpc = vi.fn().mockResolvedValueOnce({data:null,error:null})
      .mockResolvedValueOnce({data:true,error:null}).mockResolvedValueOnce({data:true,error:null});
    const queue = new SupabaseTelegramAlertQueue({rpc}, true);
    expect(await queue.claim("-12345")).toBeNull();
    expect(await queue.begin("01234567-1234-4234-8234-012345678901", "-12345")).toBe(true);
    await queue.finish("01234567-1234-4234-8234-012345678901", "unknown", null, null);
    expect(rpc.mock.calls.map(call => call[0])).toEqual([
      "claim_telegram_cs_alert_batch", "begin_telegram_cs_alert_send", "finish_telegram_cs_alert_batch",
    ]);
    expect(rpc.mock.calls[2]?.[1]).toMatchObject({p_outcome:"unknown",p_provider_message_id:null});
  });
});

it("keeps the CS branch dormant by default and rejects invalid independent config", async()=>{
 const env = parseNotificationEnv({NOTIFICATION_WORKER_ID:"cs-test",SUPABASE_URL:"https://example.supabase.co",SUPABASE_SERVICE_ROLE_KEY:"s".repeat(48),WEB_PUSH_VAPID_SUBJECT:"mailto:ops@byus.kr",WEB_PUSH_VAPID_PUBLIC_KEY:"a".repeat(88),WEB_PUSH_VAPID_PRIVATE_KEY:"b".repeat(43)});
 await expect(runTelegramCsWorkerOnce(env)).resolves.toBe(0);
 await expect(runTelegramCsWorkerOnce({...env,telegram:{...env.telegram,csMode:"enabled",csToken:"bad",csChatId:"-123456"}})).rejects.toThrow("TELEGRAM_CS_CONFIG_INVALID");
});

it("renders the submitted page and applicant in a mixed CS batch", () => {
  const text = renderTelegramAlertMessage([...csAlerts, {
    ...alerts[0]!, kind:"page_application", actor_name:"예시 팬", actor_email:null,
    application:{id:inquiryId,name:"한강 크루",kind:"hobby"},
  }]);
  for (const label of ["새 CS 문의 접수","한강 크루 · 취미","신청자: 예시 팬","/admin/groups?applicationId="+inquiryId]) expect(text).toContain(label);
});
