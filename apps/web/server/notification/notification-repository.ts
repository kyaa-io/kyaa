import { emailBlockedNoticeText } from "@/features/notification/email-settings-copy";
import { eventReviewText } from "@/features/notification/event-review-copy";
import "server-only";
import { createHash } from "node:crypto";
import { type SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/server/data/client";
import type {
  NotificationItem,
  NotificationPreferences,
} from "../../features/notification/domain/notification-model";

import { groupNotificationPathSchema, notificationItemSchema } from "@/features/notification/domain/notification-model";
import { openAppWebPath } from "@/server/app-link/open-app-redirect";

type Db = Pick<SupabaseClient, "from" | "rpc">;
type Row = Record<string, unknown>;
export interface NotificationRepository {
  list(input: {
    appUserId: string;
    locale: "ko" | "en";
    recipientLinks?: boolean;
    /** Adds actor, target and thumbnailUrl (/api/notifications?fields=actor). Without it the items keep their old keys. */
    facts?: boolean;
  }): Promise<NotificationItem[]>;
  markRead(input: {
    appUserId: string;
    notificationId: string;
  }): Promise<boolean>;
  markAllRead(appUserId: string): Promise<void>;
  putSubscription(input: {
    appUserId: string;
    endpoint: string;
    p256dh: string;
    auth: string;
    userAgent: string | null;
    /** 허락한 브라우저의 시간대와 허락을 받은 자리. 있으면 최애 새 글·응모 결과 푸시의 받는 사람으로 기록한다. */
    consent?: { timeZone: string; source: "raffle" | "favorite" | "settings" };
  }): Promise<void>;
  deleteSubscription(input: {
    appUserId: string;
    endpoint: string;
  }): Promise<void>;
  /** 이 회원이 브라우저 알림을 켜 둔 기기가 하나라도 있는지(허락 묻기 대상에서 뺄 때 쓴다). */
  hasBrowserSubscription(appUserId: string): Promise<boolean>;
  getPreferences(appUserId: string): Promise<NotificationPreferences>;
  patchPreferences(input: {
    appUserId: string;
    liveReminders?: boolean;
    surveyReminders?: boolean;
    benefitNotifications?: boolean;
    replyNotifications?: boolean;
    officialPostNotifications?: boolean;
    scheduleNotifications?: boolean;
    artistActivityNotifications?: boolean;
    artistOnlineNotifications?: boolean;
    socialNotifications?: boolean;
    friendActivityNotifications?: boolean;
    activityEmailNotifications?: boolean;
    marketingNotifications?: boolean;
    participationNotifications?: boolean;
    timeZone?: string;
  }): Promise<NotificationPreferences>;
  enqueueDue(now: string): Promise<number>;
}
export class NotificationSubscriptionBusyError extends Error {
  constructor() {
    super("Push subscription transfer is busy");
    this.name = "NotificationSubscriptionBusyError";
  }
}

function one(value: unknown): Row | null {
  return Array.isArray(value)
    ? ((value[0] as Row | undefined) ?? null)
    : value && typeof value === "object"
      ? (value as Row)
      : null;
}
function text(value: unknown, fallback: string) {
  return typeof value === "string" && value.trim() ? value : fallback;
}
/** E6: the artist's name and the post or page are stored on the notice when it is written; the count grows within the hour. */
export function artistNotificationText(kind: "artist_comment" | "artist_online", payload: Row, locale: "ko" | "en") {
  const ko = locale === "ko";
  const name = text(payload.artistName, ko ? "아티스트" : "The artist");
  if (kind === "artist_online") return { title: ko ? `${name} 님이 팬페이지에 들어왔어요` : `${name} is on the fan page`, detail: text(payload.pageName, ko ? "팬페이지" : "Fan page") };
  const count = typeof payload.count === "number" && Number.isInteger(payload.count) && payload.count > 1 ? payload.count : 1;
  return {
    title: ko ? (count > 1 ? `${name} 님이 댓글 ${count}개를 남겼어요` : `${name} 님이 댓글을 남겼어요`) : (count > 1 ? `${name} left ${count} comments` : `${name} left a comment`),
    detail: text(payload.postTitle, ko ? "게시글" : "Post"),
  };
}
const factsSchema = notificationItemSchema.pick({ actor: true, target: true, thumbnailUrl: true }).required();
/** The person, the subject and the picture get_owned_web_notifications_facts adds to a row. A malformed value is dropped, not the row. */
export function notificationRowFacts(row: Row): Pick<NotificationItem, "actor" | "target" | "thumbnailUrl"> {
  const pick = <K extends "actor" | "target" | "thumbnailUrl">(key: K, value: unknown) => {
    const read = factsSchema.shape[key].safeParse(value ?? null);
    return read.success ? read.data : null;
  };
  return { actor: pick("actor", row.actor), target: pick("target", row.target), thumbnailUrl: pick("thumbnailUrl", row.thumbnail_url) };
}
export function projectNotificationRow(
  row: Row,
  locale: "ko" | "en",
  recipientLinks = false,
): NotificationItem {
  const kind = String(row.kind) as NotificationItem["kind"];
  const directWeb = groupNotificationPathSchema.safeParse(row.deep_link).success;
  if (kind === "group_notice") {
    // B8: 페이지 이름과 공지 제목은 보낼 때 저장한다. 본문 발췌는 싣지 않는다. 경로는 지금 그 공지를 볼 수 있을 때만 온다(fan_web_notification_path).
    const payload = one(row.payload) ?? {};
    const page = text(payload.pageName, locale === "ko" ? "페이지" : "Page");
    return { id: String(row.id), kind, title: locale === "ko" ? `${page} 공지` : `Notice from ${page}`, detail: text(payload.postTitle, locale === "ko" ? "새 공지" : "New notice"), createdAt: String(row.created_at), readAt: row.read_at == null ? null : String(row.read_at), deepLink: String(row.deep_link) };
  }
  if (kind === "group_raffle_result" || (kind === "group_raffle_won" && typeof one(row.payload)?.prizeName === "string")) {
    const payload = one(row.payload) ?? {};
    return { id: String(row.id), kind, title: kind === "group_raffle_won" ? (locale === "ko" ? "추첨에 당첨됐어요" : "You won the draw") : (locale === "ko" ? "추첨 결과가 나왔어요" : "The draw results are ready"), detail: text(payload.prizeName, locale === "ko" ? "경품" : "Prize"), createdAt: String(row.created_at), readAt: row.read_at == null ? null : String(row.read_at), deepLink: String(row.deep_link) };
  }
  if (kind === "email_delivery_blocked") {
    const payload = one(row.payload) ?? {};
    const said = emailBlockedNoticeText(payload.state, typeof payload.destinationLabel === "string" && payload.destinationLabel.trim() ? payload.destinationLabel : null, locale);
    return { id: String(row.id), kind, title: said.title, detail: said.detail, createdAt: String(row.created_at), readAt: row.read_at == null ? null : String(row.read_at), deepLink: String(row.deep_link) };
  }
  if (kind === "artist_comment" || kind === "artist_online") {
    const said = artistNotificationText(kind, one(row.payload) ?? {}, locale);
    return { id: String(row.id), kind, title: said.title, detail: said.detail, createdAt: String(row.created_at), readAt: row.read_at == null ? null : String(row.read_at), deepLink: String(row.deep_link) as NotificationItem["deepLink"] };
  }
  const webCopy = {
    group_event_reviewed: ["행사 승인 검토가 끝났어요", "결과를 확인해 주세요.", "Event review finished", "View the result."],
    group_raffle_won: ["추첨에 당첨됐어요", "수령 기한과 경품 정보를 확인해 주세요.", "You won the draw", "Check the claim deadline and prize details."],
    support_reply: ["문의 답변이 도착했어요", "앱에서 답변을 확인해 주세요.", "Your support reply is ready", "View the reply in the app."],
    stamp_issued: ["새 스탬프가 발급됐어요", "내 스탬프를 확인해 주세요.", "You received a new stamp", "View your stamp in the app."],
    participation_deadline: ["참여 마감이 다가오고 있어요", "진행 중인 덕질을 확인해 주세요.", "A mission closes soon", "Check your unfinished mission in the app."],
    fan_friend_request: ["친구 요청이 도착했어요", "친구 요청을 확인해 주세요.", "New friend request", "Review your friend request."],
    fan_dm_request: ["메시지 요청이 도착했어요", "메시지 요청을 확인해 주세요.", "New message request", "Review your message request."],
    fan_dm_message: ["새 메시지가 도착했어요", "대화를 이어가 보세요.", "New message", "Continue the conversation."],
    friend_post: ["팬 친구가 새 글을 남겼어요", "친구의 새 글을 확인해 주세요.", "A fan friend shared a post", "Read your friend's new post."],
    friend_reaction: ["팬 친구가 반응을 남겼어요", "내 글에 남겨진 반응을 확인해 주세요.", "A fan friend reacted", "View the reaction on your content."],
    content_reply: ["새 댓글이 도착했어요", "내 글에 남겨진 댓글을 확인해 주세요.", "New comment", "View the comment on your conversation."],
    official_post: ["공식 소식이 도착했어요", "최애의 새로운 소식을 확인해 주세요.", "New official update", "Read the latest update from your favorite."],
    schedule_reminder: ["다가오는 일정이 있어요", "알림을 신청한 일정을 확인해 주세요.", "An event is coming up", "View the event you subscribed to."],
    schedule_changed: ["일정이 변경됐어요", "변경된 시간과 참여 방법을 확인해 주세요.", "Event updated", "Check the updated time and participation details."],
    schedule_cancelled: ["일정이 취소됐어요", "알림을 신청한 일정의 취소 안내를 확인해 주세요.", "Event cancelled", "View the cancellation of your subscribed event."],
    schedule_suggestion_reviewed: ["일정 제안 검토가 끝났어요", "내 요청에서 결과를 확인해 주세요.", "Schedule suggestion reviewed", "View the result in your requests."],
    fanpage_request_reviewed: ["페이지 개설 신청 검토가 끝났어요", "내 신청에서 결과를 확인해 주세요.", "Page request reviewed", "View the result in your requests."],
  } as const;
  if (kind in webCopy) {
    const copy = webCopy[kind as keyof typeof webCopy];
    // Only the decision and the title are read. Notifications from before they were stored keep the wording above.
    const stored = kind === "group_event_reviewed" ? one(row.payload) : null;
    const name = typeof stored?.eventTitle === "string" ? stored.eventTitle.trim() : "";
    const eventReview = name && (stored?.decision === "approved" || stored?.decision === "rejected") ? { decision: stored.decision as "approved" | "rejected", name } : undefined;
    if (eventReview) {
      const said = eventReviewText(locale, eventReview);
      return { id: String(row.id), kind, title: said.title, detail: said.detail, createdAt: String(row.created_at), readAt: row.read_at == null ? null : String(row.read_at), deepLink: String(row.deep_link), eventReview };
    }
    const folded = kind === "official_post" ? one(row.payload)?.count : undefined;
    const count = typeof folded === "number" && Number.isInteger(folded) && folded > 1 ? folded : undefined;
    return { id: String(row.id), kind, title: copy[locale === "ko" ? 0 : 2], detail: copy[locale === "ko" ? 1 : 3], createdAt: String(row.created_at), readAt: row.read_at == null ? null : String(row.read_at), ...(count ? { count } : {}), deepLink: !directWeb && ["fan_friend_request", "fan_dm_request", "fan_dm_message", "support_reply", "stamp_issued", "participation_deadline"].includes(kind)
      ? openAppWebPath(`returnTo=${encodeURIComponent(String(row.deep_link))}`) : String(row.deep_link) };
  }
  const live = one(row.live_events);
  const benefit = one(row.benefits);
  const liveLoc =
    (Array.isArray(live?.live_event_localizations)
      ? live.live_event_localizations
      : ([] as unknown[])
    )
      .map(one)
      .find((v) => v?.locale === locale) ?? null;
  const benefitLoc =
    (Array.isArray(benefit?.benefit_localizations)
      ? benefit.benefit_localizations
      : ([] as unknown[])
    )
      .map(one)
      .find((v) => v?.locale === locale) ?? null;
  const payload = one(row.payload) ?? {};
  const storedDeepLink =
    typeof row.deep_link === "string" ? row.deep_link : null;
  const liveTitle = text(liveLoc?.title, locale === "ko" ? "라이브" : "LIVE");
  const benefitTitle = text(
    benefitLoc?.title,
    locale === "ko" ? "새 혜택" : "New benefit",
  );
  const fulfillmentStatus = text(payload.fulfillmentStatus, "");
  const fulfillmentLabel = ({
    ko: { information_required: "정보 입력 필요", ready: "준비 완료", shipping_preparing: "배송 준비 중", shipping_in_transit: "배송 중", shipping_completed: "배송 완료", pickup_available: "수령 가능", pickup_completed: "수령 완료", digital_delivered: "지급 완료" },
    en: { information_required: "Information required", ready: "Ready", shipping_preparing: "Preparing shipment", shipping_in_transit: "In transit", shipping_completed: "Delivered", pickup_available: "Ready for pickup", pickup_completed: "Picked up", digital_delivered: "Delivered" },
  } as const)[locale][fulfillmentStatus as "information_required" | "ready" | "shipping_preparing" | "shipping_in_transit" | "shipping_completed" | "pickup_available" | "pickup_completed" | "digital_delivered"];
  const copy = kind === "runmusic_result"
      ? [locale === "ko" ? "RUNMUSIC 추첨 결과가 나왔어요" : "Your RUNMUSIC results are ready", locale === "ko" ? "참여한 이벤트의 추첨 결과를 확인해 주세요." : "Check the draw results for the event you entered."]
      : kind === "live_reserved"
      ? [locale === "ko" ? `${liveTitle} 예약이 완료됐어요` : `${liveTitle} is reserved`, locale === "ko" ? "예약한 LIVE 알림을 보내드릴게요." : "We'll remind you about this LIVE."]
      : kind === "live_changed"
        ? [locale === "ko" ? `${liveTitle} 일정이 변경됐어요` : `${liveTitle} schedule changed`, locale === "ko" ? "변경된 일정을 확인해 주세요." : "Review the updated schedule."]
        : kind === "live_cancelled"
          ? [locale === "ko" ? `${liveTitle}가 취소됐어요` : `${liveTitle} was cancelled`, locale === "ko" ? "예약한 LIVE가 취소되었습니다." : "Your reserved LIVE was cancelled."]
          : kind === "live_24h"
      ? [
          locale === "ko"
            ? `${liveTitle}, 24시간 전이에요`
            : `${liveTitle} starts in 24 hours`,
          locale === "ko"
            ? "예약한 라이브를 미리 확인해 주세요."
            : "Check your reserved LIVE.",
        ]
      : kind === "live_10m"
        ? [
            locale === "ko"
              ? `${liveTitle}, 10분 후 시작해요`
              : `${liveTitle} starts in 10 minutes`,
            locale === "ko"
              ? "곧 라이브가 시작됩니다."
              : "Your LIVE is about to begin.",
          ]
        : kind === "survey_reminder"
          ? [
              locale === "ko"
                ? `${liveTitle} 후기를 남겨 주세요`
                : `Tell us about ${liveTitle}`,
              locale === "ko"
                ? "참여한 라이브 설문이 기다리고 있어요."
                : "Your LIVE survey is ready.",
            ]
          : kind === "level_up"
            ? [
                locale === "ko"
                  ? `팬 레벨이 ${text(payload.currentLevel, "새 레벨")}로 올랐어요`
                  : `Your fan level is now ${text(payload.currentLevel, "upgraded")}`,
                locale === "ko"
                  ? "패스포트에서 새로운 팬 레벨을 확인해 보세요."
                  : "See your new level in Passport.",
              ]
            : kind === "benefit_unlocked"
              ? [
                  locale === "ko"
                    ? `${benefitTitle} 혜택이 열렸어요`
                    : `${benefitTitle} is unlocked`,
                  locale === "ko"
                    ? "팬 활동으로 새 혜택을 받을 수 있게 되었어요."
                    : "Your fan activity unlocked a new benefit.",
                ]
              : kind === "benefit_won"
                ? [locale === "ko" ? `${benefitTitle}에 당첨됐어요` : `You won ${benefitTitle}`, locale === "ko" ? "MY에서 당첨 결과를 확인해 주세요." : "Review your reward in MY."]
                : kind === "recipient_information_required"
                  ? [locale === "ko" ? "수령 정보를 입력해 주세요" : "Enter recipient information", locale === "ko" ? `${benefitTitle} 수령에 필요한 정보를 입력해 주세요.` : `Provide the information needed to receive ${benefitTitle}.`]
                  : kind === "fulfillment_meaningful_update"
                    ? [locale === "ko" ? `${benefitTitle} 수령 상태가 변경됐어요` : `${benefitTitle} status changed`, fulfillmentLabel ?? (locale === "ko" ? "MY에서 현재 수령 상태를 확인해 주세요." : "Review the current status in MY.")]
                    : kind === "collectible_claim_available"
                      ? [locale === "ko" ? "Collectible을 받을 수 있어요" : "Your Collectible is ready", locale === "ko" ? `${liveTitle} Collectible을 수령해 주세요.` : `Claim your ${liveTitle} Collectible.`]
                      : kind === "collectible_claim_expiring"
                        ? [locale === "ko" ? "Collectible 수령 기간이 곧 끝나요" : "Your Collectible claim period ends soon", locale === "ko" ? `${liveTitle} Collectible을 기간 안에 수령해 주세요.` : `Claim your ${liveTitle} Collectible before the deadline.`]
                        : kind === "benefit_available"
                          ? [
                  locale === "ko"
                    ? `${benefitTitle} 혜택이 열렸어요`
                    : `${benefitTitle} is available`,
                  locale === "ko"
                    ? "받을 수 있는 혜택을 확인해 보세요."
                    : "See the benefit now.",
                ]
                          : (() => { throw new Error("notifications projection invalid"); })();
  const sourceKey = typeof row.source_key === "string" ? row.source_key : "";
  const recipientMatch = /^recipient_information_required:([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}):[1-9][0-9]*$/i.exec(sourceKey);
  const deepLink = kind === "runmusic_result" ? "/connect/runmusic/results"
    : recipientLinks && kind === "recipient_information_required" && recipientMatch
    ? `/my/rewards/${recipientMatch[1]}/recipient`
    :
    storedDeepLink ??
    (kind === "benefit_available"
      ? `/benefits/${text(benefit?.id, "")}`
      : `/live/${text(live?.slug, "")}${kind === "survey_reminder" ? "/survey" : ""}`);
  return {
    id: String(row.id),
    kind,
    title: copy[0],
    detail: copy[1],
    createdAt: String(row.created_at),
    readAt: row.read_at ? String(row.read_at) : null,
    deepLink: deepLink as NotificationItem["deepLink"],
  };
}

export function createNotificationRepository(
  config: { url: string | undefined; serviceRoleKey: string | undefined },
  client?: Db,
): NotificationRepository {
  const db =
    client ??
    createClient(config.url, config.serviceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  async function getPreferences(
    appUserId: string,
  ): Promise<NotificationPreferences> {
    const [pref, sub] = await Promise.all([
      db
        .from("notification_preferences")
        .select("activity_email_notifications,live_reminders,survey_reminders,benefit_notifications,reply_notifications,official_post_notifications,schedule_notifications,artist_activity_notifications,artist_online_notifications,social_notifications,friend_activity_notifications,participation_notifications,marketing_notifications")
        .eq("app_user_id", appUserId)
        .maybeSingle(),
      db
        .from("push_subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("app_user_id", appUserId)
        .is("disabled_at", null),
    ]);
    if (pref.error || sub.error)
      throw new Error("notification preferences unavailable");
    return {
      activityEmailNotifications: pref.data?.activity_email_notifications ?? true,
      liveReminders: pref.data?.live_reminders ?? true,
      surveyReminders: pref.data?.survey_reminders ?? true,
      benefitNotifications: pref.data?.benefit_notifications ?? true,
      replyNotifications: pref.data?.reply_notifications ?? true,
      officialPostNotifications: pref.data?.official_post_notifications ?? true,
      scheduleNotifications: pref.data?.schedule_notifications ?? true,
      artistActivityNotifications: pref.data?.artist_activity_notifications ?? true,
      artistOnlineNotifications: pref.data?.artist_online_notifications ?? true,
      socialNotifications: pref.data?.social_notifications ?? true,
      friendActivityNotifications: pref.data?.friend_activity_notifications ?? true,
      marketingNotifications: pref.data?.marketing_notifications === true,
      participationNotifications: pref.data?.participation_notifications ?? true,
      browserSubscription: (sub.count ?? 0) > 0 ? "subscribed" : "unsubscribed",
    };
  }
  return {
    async list({ appUserId, locale, recipientLinks = false, facts = false }) {
      const drained = await db.rpc("fan_web_drain_notification_intents", { p_app_user_id: appUserId, p_limit: 100 });
      if (drained.error) throw new Error("notifications unavailable");
      const { data, error } = await db.rpc(facts ? "get_owned_web_notifications_facts" : "get_owned_web_notifications", { p_app_user_id: appUserId, p_locale: locale });
      if (error) throw new Error("notifications unavailable");
      return (data ?? []).map((row: unknown) => facts
        ? { ...projectNotificationRow(row as Row, locale, recipientLinks), ...notificationRowFacts(row as Row) }
        : projectNotificationRow(row as Row, locale, recipientLinks),
      );
    },
    async markRead({ appUserId, notificationId }) {
      const { data, error } = await db.rpc("mark_owned_web_notifications_read", { p_app_user_id: appUserId, p_notification_id: notificationId });
      if (error) throw new Error("notification update failed");
      return Boolean(data);
    },
    async markAllRead(appUserId) {
      const { error } = await db.rpc("mark_owned_web_notifications_read", { p_app_user_id: appUserId, p_notification_id: null });
      if (error) throw new Error("notification update failed");
    },
    async putSubscription(input) {
      const endpointHash = createHash("sha256")
        .update(input.endpoint)
        .digest("hex");
      const { data, error } = await db.rpc("register_push_subscription", {
        p_app_user_id: input.appUserId,
        p_endpoint: input.endpoint,
        p_endpoint_hash: endpointHash,
        p_p256dh: input.p256dh,
        p_auth_secret: input.auth,
        p_user_agent: input.userAgent,
      });
      if (error) {
        if (error.code === "55P03")
          throw new NotificationSubscriptionBusyError();
        throw new Error("subscription save failed");
      }
      if (data !== true) throw new Error("subscription save failed");
      if (input.consent) {
        const recorded = await db.rpc("web_push_record_consent", {
          p_app_user_id: input.appUserId,
          p_time_zone: input.consent.timeZone,
          p_source: input.consent.source,
        });
        if (recorded.error) throw new Error("subscription save failed");
      }
    },
    async deleteSubscription(input) {
      const endpointHash = createHash("sha256")
        .update(input.endpoint)
        .digest("hex");
      const { error } = await db.rpc("fan_web_disable_push_subscription", { p_app_user_id: input.appUserId, p_endpoint_hash: endpointHash });
      if (error) throw new Error("subscription delete failed");
    },
    async hasBrowserSubscription(appUserId) {
      const { count, error } = await db
        .from("push_subscriptions")
        .select("id", { count: "exact", head: true })
        .eq("app_user_id", appUserId)
        .is("disabled_at", null);
      if (error) throw new Error("subscription lookup failed");
      return (count ?? 0) > 0;
    },
    getPreferences,
    async patchPreferences(input) {
      const { error } = await db.rpc("fan_web_patch_notification_preferences", {
        p_app_user_id: input.appUserId,
        p_patch: {
          ...(input.liveReminders === undefined ? {} : { live_reminders: input.liveReminders }),
          ...(input.surveyReminders === undefined ? {} : { survey_reminders: input.surveyReminders }),
          ...(input.benefitNotifications === undefined ? {} : { benefit_notifications: input.benefitNotifications }),
          ...(input.replyNotifications === undefined ? {} : { reply_notifications: input.replyNotifications }),
          ...(input.officialPostNotifications === undefined ? {} : { official_post_notifications: input.officialPostNotifications }),
          ...(input.scheduleNotifications === undefined ? {} : { schedule_notifications: input.scheduleNotifications }),
          ...(input.artistActivityNotifications === undefined ? {} : { artist_activity_notifications: input.artistActivityNotifications }),
          ...(input.artistOnlineNotifications === undefined ? {} : { artist_online_notifications: input.artistOnlineNotifications }),
          ...(input.socialNotifications === undefined ? {} : { social_notifications: input.socialNotifications }),
          ...(input.friendActivityNotifications === undefined ? {} : { friend_activity_notifications: input.friendActivityNotifications }),
          ...(input.activityEmailNotifications === undefined ? {} : { activity_email_notifications: input.activityEmailNotifications }),
          ...(input.marketingNotifications === undefined ? {} : { marketing_notifications: input.marketingNotifications }),
          ...(input.participationNotifications === undefined ? {} : { participation_notifications: input.participationNotifications }),
        },
      });
      if (error) throw new Error("notification preferences update failed");
      if (input.marketingNotifications === true && input.timeZone) {
        const zone = await db.rpc("set_event_reminder_time_zone", { p_app_user_id: input.appUserId, p_time_zone: input.timeZone });
        // The consent is already saved; without a zone the reminder goes at 09:00 Korea time.
        if (zone.error) console.error("REMINDER_TIME_ZONE_SAVE_FAILED");
      }
      return getPreferences(input.appUserId);
    },
    async enqueueDue(now) {
      const { data, error } = await db.rpc("enqueue_due_fan_notifications", {
        p_now: now,
      });
      if (error) throw new Error("notification enqueue failed");
      return Number(data ?? 0);
    },
  };
}
