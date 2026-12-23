import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { resetDukjilCatalogCache } from "@/features/dukjil/ui/dukjil-provider";
import { PassportCollectionScreen, PassportDetailScreen, StampDetailOverlay, StampDetailScreen } from "./passport-screens";

const getAccessToken = vi.fn(async () => "access-token");
const push = vi.fn();
const back = vi.fn();
const explorerBaseUrl = "https://sepolia-explorer.giwa.io";
const maskedHash = (value: string) => `${value.slice(0, 8)}…${value.slice(-6)}`;
let locale = "ko";
let returnTo: string | null = null;
vi.mock("@/features/auth/client/auth-fallback", () => ({ usePrivy: () => ({ ready: true, authenticated: true, user: { id: "did:privy:fan" }, getAccessToken }) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/passports", useRouter: () => ({ push, back }), useSearchParams: () => { const params = new URLSearchParams(`locale=${locale}`); if (returnTo) params.set("returnTo", returnTo); return params; } }));

const celebrity = { slug: "kara", name: "KARA", image: { url: "/images/guest-home/kara-card.jpg", alt: "KARA", position: "center" } };
const mint = { status: "minted", txHash: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", tokenId: "42" };
const passport = { id: "11111111-1111-4111-8111-111111111111", owner: { nickname: null }, celebrity, businessStatus: "issued", mint, issuedAt: "2026-07-21T00:00:00.000Z", score: { points: 15, level: "Silver" }, stampSummary: { knowledge: 1, reservation: 1, attendance: 0, survey: 0, total: 2 }, display: { level: "실버", mintStatus: "발급 완료" } };
const context = { sourceType: "quiz_pass", sourceId: "88888888-8888-4888-8888-888888888888", live: null };
const stamps = [
  { id: "22222222-2222-4222-8222-222222222222", type: "knowledge", businessStatus: "issued", mint, issuedAt: "2026-07-20T00:00:00.000Z", activityId: "44444444-4444-4444-8444-444444444444", context, display: { type: "팬 인증", mintStatus: "발급 완료" } },
  { id: "33333333-3333-4333-8333-333333333333", type: "reservation", businessStatus: "issued", mint, issuedAt: "2026-07-21T00:00:00.000Z", activityId: "55555555-5555-4555-8555-555555555555", context: { sourceType: "live_reservation", sourceId: "99999999-9999-4999-8999-999999999999", live: { slug: "kara-live", title: "KARA LIVE", linkable: true } }, display: { type: "라이브 예약", mintStatus: "발급 완료" } },
];
const stampDetail = { id: stamps[0].id, type: "knowledge", businessStatus: "issued", mint, issuedAt: "2026-07-20T00:00:00.000Z", passport: { id: passport.id }, owner: { nickname: null }, celebrity, activity: { id: stamps[0].activityId, type: "knowledge", occurredAt: "2026-07-20T00:00:00.000Z", points: 1, context, display: { type: "팬 인증" } }, display: { type: "팬 인증", mintStatus: "발급 완료" } };

describe("passport fan screens", () => {
  it.each(["ko", "en"])("renders one First Like beside normal stamps without changing the score (%s)", async (selectedLocale) => {
    locale = selectedLocale;
    const detail = { ...passport, stamps, activities: [], progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false }, nextBenefit: null,
      firstReaction: { reactionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1", stampId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", activityId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3", reactionType: "FirstReaction", mintStatus: "minted", txHash: `0x${"b".repeat(64)}`, issuedAt: "2026-07-19T00:00:00Z" } };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ passport: detail })));
    const { container } = render(<PassportDetailScreen id={passport.id} explorerBaseUrl="javascript:alert(1)" />);
    const card = await screen.findByRole("button", { name: selectedLocale === "ko" ? "첫 좋아요" : "First Like" });
    expect(container.querySelectorAll("[data-stamp-type]")).toHaveLength(3);
    expect(decodeURIComponent(card.querySelector("img")!.getAttribute("src")!)).toContain("/images/stamps/ink-v1/first-like.webp");
    expect(within(card).queryByRole("link")).not.toBeInTheDocument();
    expect(await screen.findByRole("link", { name: selectedLocale === "ko" ? /^3\s*스탬프$/ : /^3\s*Stamps$/ })).toHaveAttribute("href", "#mission-book");
    expect(screen.getByText(selectedLocale === "ko" ? "팬 점수" : "Fan Score").previousSibling).toHaveTextContent("15");
    expect(detail.stampSummary.total).toBe(2);
    expect(card).not.toHaveTextContent(/디지털|Digital|0x/);
    fireEvent.click(card);
    const dialog = await screen.findByRole("dialog", { name: selectedLocale === "ko" ? "스탬프 상세" : "Stamp details" });
    expect(within(dialog).getByRole("heading", { name: selectedLocale === "ko" ? "첫 좋아요" : "First Like" })).toBeInTheDocument();
    expect(within(dialog).queryByText(/팬 점수|Fan Score/)).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByText(selectedLocale === "ko" ? "기록 등록 정보" : "Record registration details"));
    expect(within(dialog).queryByRole("link")).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: selectedLocale === "ko" ? "상세 닫기" : "Close details" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  beforeEach(() => {
    locale = "ko";
    returnTo = null;
    vi.clearAllMocks();
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    });
  });

  it.each([
    ["ko", "패스포트 불러오는 중"],
    ["en", "Loading Passport"],
  ] as const)("localizes the %s Passport loading status", (selectedLocale, name) => {
    locale = selectedLocale;
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => undefined)));
    render(<PassportCollectionScreen />);
    expect(screen.getByRole("status", { name })).toHaveAttribute("aria-busy", "true");
  });

  it.each([
    ["queued", "기록을 등록하고 있어요"],
    ["processing", "기록을 등록하고 있어요"],
    ["retryable", "기록을 등록하고 있어요"],
    ["permanent_failure", "기록 등록 상태를 확인해 주세요"],
    ["minted", "기록 등록이 완료됐어요"],
  ] as const)("shows the %s record registration state without changing the issued Stamp", async (status, expected) => {
    const statusMint = status === "minted" ? mint : { status, txHash: null, tokenId: null };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ stamp: { ...stampDetail, mint: statusMint } })));

    render(<StampDetailScreen id={stampDetail.id} explorerBaseUrl={explorerBaseUrl} />);

    expect(await screen.findByText(expected)).toBeInTheDocument();
    expect(screen.getByText("받은 날").nextSibling).toHaveTextContent("2026");
    if (status === "queued") {
      fireEvent.click(screen.getByText("기록 등록 정보"));
      expect(screen.getByText("등록 확인 정보가 아직 없어요.")).toBeInTheDocument();
    }
  });

  it("does not show a completed registration when a minted record has no transaction hash", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      stamp: { ...stampDetail, mint: { status: "minted", txHash: null, tokenId: "42" } },
    })));

    render(<StampDetailScreen id={stampDetail.id} explorerBaseUrl={explorerBaseUrl} />);

    expect(await screen.findByText("기록 등록 상태를 확인해 주세요")).toBeInTheDocument();
    expect(screen.queryByText("기록 등록이 완료됐어요")).not.toBeInTheDocument();
  });

  it.each(["ko", "en"])("retains the existing collection detail and section links (%s)", async (selectedLocale) => {
    locale = selectedLocale;
    const open = locale === "ko" ? "패스포트 보기" : "Open Passport";
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ passports: [passport] }), { status: 200 })));
    const { container } = render(<PassportCollectionScreen />);
    expect(await screen.findByRole("heading", { name: "KARA" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: `KARA · ${open}` })).toHaveAttribute("href", `/passports/${passport.id}?locale=${locale}`);
    expect(await screen.findByRole("link", { name: locale === "ko" ? /^2\s*스탬프$/ : /^2\s*Stamps$/ })).toHaveAttribute("href", `/passports/${passport.id}?locale=${locale}#mission-book`);
    expect(screen.getByRole("link", { name: open })).toHaveAttribute("href", `/passports/${passport.id}?locale=${locale}`);
    expect(container.querySelector("img[data-image-presentation=passportCard]")).toBeInTheDocument();
    expect(container.querySelector("#collection")).toBeInTheDocument();
    expect(container.querySelector("a a")).toBeNull();
    expect(screen.queryByText("기록 등록이 완료됐어요")).not.toBeInTheDocument();
  });

  it("shows the server stage and committed badge asset in the opted-in collection", async () => {
    const staged = { ...passport, score: { ...passport.score, stageProgress: {
      policyVersion: 2,
      current: { key: "silver-2", tier: "Silver", subdivision: 2, rank: 3, minimumScore: 30 },
      next: { key: "gold-1", tier: "Gold", subdivision: 1, rank: 4, minimumScore: 50 },
      remaining: 12,
      progressPercent: 40, unit: "points" as const,
    } } };
    const fetcher = vi.fn(async () => Response.json({ passports: [staged] }));
    vi.stubGlobal("fetch", fetcher);
    const { container } = render(<PassportCollectionScreen />);

    const stageButton = await screen.findByRole("button", { name: /KARA · 실버 Ⅱ/ });
    expect(stageButton.closest("a")).toBeNull();
    fireEvent.click(stageButton);
    expect(screen.getByRole("tooltip")).toHaveTextContent("골드까지 12점");
    expect([...container.querySelectorAll("img")].some((image) => decodeURIComponent(image.src).includes("/emblem-v2/badge/silver-2.webp"))).toBe(true);
    expect(fetcher).toHaveBeenCalledWith("/api/passports?locale=ko&tierStages=1&firstLikeStamp=1", expect.any(Object));
  });

  it("optimizes allowlisted HTTPS and local collection photos through the shared policy", async () => {
    const external = { ...passport, id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", celebrity: {
      slug: "xin", name: "엑신", image: {
        url: "https://kyaa.io/public-assets/cms-assets/celebrities/xin/profile-f2ec8b19121877f6.jpg",
        alt: "엑신 멤버들의 행사 단체 사진", position: "center bottom",
      },
    } };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ passports: [external, passport] })));
    render(<PassportCollectionScreen />);
    const remotePhoto = await screen.findByRole("img", { name: external.celebrity.image.alt });
    expect(remotePhoto.getAttribute("src")).toContain("/_next/image?");
    expect(remotePhoto.getAttribute("srcset")).toContain(encodeURIComponent(external.celebrity.image.url));
    expect(remotePhoto).toHaveStyle({ objectPosition: "50% 100%" });
    const localPhoto = screen.getByRole("img", { name: "KARA" });
    expect(localPhoto.getAttribute("src")).toContain("/_next/image?");
    expect(localPhoto.getAttribute("srcset")).toContain(encodeURIComponent(celebrity.image.url));
  });

  it("fails closed when the Passport collection API DTO is malformed", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({
      passports: [{ ...passport, display: undefined }],
    }), { status: 200 })));

    render(<PassportCollectionScreen />);

    expect(await screen.findByRole("alert")).toHaveTextContent("기록을 불러오지 못했어요.");
    expect(screen.getByRole("button", { name: "다시 불러오기" })).toBeInTheDocument();
  });

  it("renders each actual Stamp, newest activity first, and separate score and stamp totals", async () => {
    const activities = [
      { id: "66666666-6666-4666-8666-666666666666", type: "knowledge", occurredAt: "2026-07-20T00:00:00.000Z", points: 1, stampId: stamps[0].id, context, display: { type: "팬 인증" } },
      { id: "77777777-7777-4777-8777-777777777777", type: "reservation", occurredAt: "2026-07-21T00:00:00.000Z", points: 1, stampId: stamps[1].id, context: stamps[1].context, display: { type: "라이브 예약" } },
    ];
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ passport: { ...passport, stamps, activities, progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false }, nextBenefit: null } }), { status: 200 })));
    const { container } = render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);
    expect(await screen.findByRole("heading", { name: "내 패스포트" })).toBeInTheDocument();
    expect(screen.queryByText("다음 순간을 기다리는 중")).not.toBeInTheDocument();
    expect(screen.getAllByRole("link").filter(link => link.getAttribute("href")?.startsWith("/stamps/"))).toHaveLength(2);
    expect(container.querySelectorAll("[data-stamp-type]")).toHaveLength(2);
    expect(screen.getByLabelText(`FAN ID: ${passport.id.slice(0, 8).toUpperCase()}`)).toHaveTextContent(passport.id.slice(0, 8).toUpperCase());
    expect(container.textContent).not.toContain(passport.id);
    expect(screen.getByLabelText("FAN NAME: 닉네임 없음")).toHaveTextContent("닉네임 없음");
    expect(screen.getByRole("link", { name: "KARA 최애 페이지 보기" })).toHaveAttribute("href", "/kara?locale=ko");
    expect(screen.getByRole("link", { name: /^15\s*팬 점수$/ })).toHaveAttribute("href", "#activity");
    expect(await screen.findByRole("link", { name: /^2\s*스탬프$/ })).toHaveAttribute("href", "#mission-book");
    expect(container.querySelector("#activity")).toBeInTheDocument();
    expect(container.querySelector("#stamp-book")).toBeInTheDocument();
    const timeline = container.querySelector("#activity ol") as HTMLElement;
    expect(timeline.children[0]).toHaveTextContent("라이브 예약");
    expect(timeline.children[0]).toHaveTextContent("KARA LIVE");
    expect(screen.getByText("팬 점수").previousSibling).toHaveTextContent("15");
    expect(screen.getByText("스탬프").previousSibling).toHaveTextContent("2");
  });

  it("keeps Passport sharing available from detail after the share Stamp is earned", async () => {
    const detail = { ...passport, stamps, activities: [], progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false }, nextBenefit: null };
    const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.startsWith(`/api/passports/${passport.id}`)) return Response.json({ passport: detail });
      if (url === "/api/community-stamps?tier=1&creator=kara") return Response.json({ stamps: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", kind: "share", celebritySlug: "kara", issuedAt: "2026-09-20T00:00:00.000Z", mint }], today: "2026-09-26" });
      if (url === "/api/community-stamps/share-link" && init?.method === "POST") return Response.json({ token: "a".repeat(32) });
      throw new Error(`Unexpected URL ${url}`);
    });
    vi.stubGlobal("fetch", fetcher);

    render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);

    expect(await screen.findByRole("button", { name: "스탬프 보기" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "공유 링크 만들기" }));
    expect(await screen.findByDisplayValue(/\/s\/a{32}\?locale=ko&utm_source=share&utm_medium=referral&utm_content=passport$/)).toBeInTheDocument();
    expect(fetcher).toHaveBeenCalledWith("/api/community-stamps/share-link", expect.objectContaining({ method: "POST" }));
  });

  it.each([
    ["a fan page address", "/kara?locale=ko", "/kara?locale=ko"],
    ["a group page address", "/pages/groups/11111111-1111-4111-8111-111111111111?locale=ko&tab=board", "/pages/groups/11111111-1111-4111-8111-111111111111?locale=ko&tab=board"],
    ["no address", null, null],
    ["a LIVE address", "/live/kara-seoul?locale=ko", null],
    ["an off-site address", "//evil.example/kara?locale=ko", null],
  ])("shows the way back to the fan page only for a fan page return address (%s)", async (_name, value, expected) => {
    returnTo = value;
    const detail = { ...passport, stamps, activities: [], progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false }, nextBenefit: null };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith(`/api/passports/${passport.id}`)) return Response.json({ passport: detail });
      return Response.json({ stamps: [], today: "2026-09-26" });
    }));
    render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);
    await screen.findByRole("link", { name: /스탬프$/ });
    const back = screen.queryByRole("link", { name: "KARA 팬페이지로" });
    if (expected) expect(back).toHaveAttribute("href", expected);
    else expect(back).toBeNull();
  });

  it("uses one total for the hero link, puts no second number on the stamp-book heading, and keeps community stamps in that section with the creator name", async () => {
    const detail = { ...passport, stamps, activities: [], progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false }, nextBenefit: null };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith(`/api/passports/${passport.id}`)) return Response.json({ passport: detail });
      if (url === "/api/community-stamps?tier=1&creator=kara") return Response.json({ stamps: [{ id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa", kind: "share", celebritySlug: "kara", issuedAt: "2026-09-20T00:00:00.000Z", mint }], today: "2026-09-26" });
      throw new Error(`Unexpected URL ${url}`);
    }));
    const { container } = render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);
    const hero = await screen.findByRole("link", { name: /^3\s*스탬프$/ });
    expect(hero).toHaveAttribute("href", "#mission-book");
    const section = container.querySelector("#stamp-book") as HTMLElement;
    expect(within(section).getByRole("heading", { name: "스탬프 모음" }).parentElement).toHaveTextContent(/^스탬프 모음$/);
    const details = section.querySelector("[data-stamp-history]") as HTMLElement;
    expect(details).toBeTruthy();
    fireEvent.click(within(section).getByRole("button", { name: /스탬프 모으기 기록 보기/ }));
    expect(details).toHaveTextContent("KARA");
    expect(details).not.toHaveTextContent("kara ·");
    // 모으기 스탬프는 있는데 머리 수와 어긋나는 빈 문구를 함께 내지 않는다.
    expect(within(section).queryByText("아직 활동 기록이 없어요.")).toBeNull();
  });

  it("renders a pending First Reaction as one display stamp without a transaction link", async () => {
    resetDukjilCatalogCache();
    onTestFinished(resetDukjilCatalogCache);
    const catalog = Promise.withResolvers<Response>();
    const detail = {
      ...passport,
      stamps: [],
      activities: [],
      stampSummary: { knowledge: 0, reservation: 0, attendance: 0, survey: 0, total: 0 },
      progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false },
      nextBenefit: null,
      firstReaction: {
        reactionId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
        stampId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
        activityId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
        reactionType: "FirstReaction",
        mintStatus: "queued",
        txHash: null,
        issuedAt: "2026-07-19T00:00:00.000Z",
      },
    };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.startsWith(`/api/passports/${passport.id}?`)) return Response.json({ passport: detail });
      if (url === "/api/community-stamps?tier=1&creator=kara") return Response.json({ stamps: [], today: "2026-07-19" });
      if (url === "/api/dukjil/catalog?locale=ko") return catalog.promise;
      throw new Error(`Unexpected URL ${url}`);
    }));

    render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);

    expect(await screen.findByRole("button", { name: "첫 좋아요" })).toBeInTheDocument();
    expect(screen.getByLabelText("첫 좋아요를 남긴 날")).toBeInTheDocument();
    expect(screen.queryByText("기록을 등록하고 있어요")).not.toBeInTheDocument();
    catalog.resolve(Response.json({ version: null, rules: {}, missionBook: null }));
    expect(await screen.findByRole("link", { name: /^1\s*스탬프$/ })).toHaveAttribute("href", "#mission-book");

    fireEvent.click(screen.getByRole("button", { name: "첫 좋아요" }));
    expect(screen.getByText("기록을 등록하고 있어요")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /첫 좋아요 등록 기록/ })).not.toBeInTheDocument();
  });

  it("links a minted First Reaction to its validated transaction while counting exactly one display stamp", async () => {
    const firstReactionTx = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      passport: {
        ...passport,
        stamps: [],
        activities: [],
        stampSummary: { knowledge: 0, reservation: 0, attendance: 0, survey: 0, total: 0 },
        progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false },
        nextBenefit: null,
        firstReaction: {
          reactionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
          stampId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2",
          activityId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3",
          reactionType: "FirstReaction",
          mintStatus: "minted",
          txHash: firstReactionTx,
          issuedAt: "2026-07-19T00:00:00.000Z",
        },
      },
    })));

    render(<PassportDetailScreen id={passport.id} explorerBaseUrl={`${explorerBaseUrl}/`} />);

    expect(await screen.findByRole("button", { name: "첫 좋아요" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /첫 좋아요 등록 기록/ })).not.toBeInTheDocument();
    const trigger = screen.getByRole("button", { name: "첫 좋아요" });
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole("dialog", { name: "스탬프 상세" });
    fireEvent.click(within(dialog).getByText("기록 등록 정보"));
    const transactionLink = within(dialog).getByRole("link", {
      name: `첫 좋아요 등록 기록 ${firstReactionTx}, 등록 기록을 새 탭에서 열기`,
    });
    expect(transactionLink).toHaveTextContent(maskedHash(firstReactionTx));
    expect(transactionLink).toHaveAttribute("href", `${explorerBaseUrl}/tx/${firstReactionTx}`);
    fireEvent.keyDown(dialog, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
    expect(await screen.findByRole("link", { name: /^1\s*스탬프$/ })).toHaveAttribute("href", "#mission-book");
  });

  it("refreshes a pending First Reaction on return and keeps the displayed history while reading", async () => {
    const tx = `0x${"b".repeat(64)}`;
    const detail = {
      ...passport, stamps: [], activities: [],
      stampSummary: { knowledge: 0, reservation: 0, attendance: 0, survey: 0, total: 0 },
      progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false },
      nextBenefit: null,
      firstReaction: { reactionId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1", stampId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2", activityId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb3", reactionType: "FirstReaction", mintStatus: "queued", txHash: null, issuedAt: "2026-09-06T01:32:55Z" },
    };
    let finish!: (response: Response) => void;
    let passportReads = 0;
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (!String(input).startsWith("/api/passports/")) return new Response(null, { status: 503 });
      passportReads += 1;
      if (passportReads === 1) return Response.json({ passport: detail });
      return new Promise<Response>(resolve => { finish = resolve; });
    });
    vi.stubGlobal("fetch", fetcher);
    const { container } = render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);
    fireEvent.click(await screen.findByRole("button", { name: "첫 좋아요" }));
    const history = await screen.findByRole("dialog", { name: "스탬프 상세" });
    fireEvent.click(within(history).getByText("기록 등록 정보"));
    expect(within(history).getByText("기록을 등록하고 있어요")).toBeInTheDocument();
    await waitFor(() => expect(fetcher).toHaveBeenCalledWith("/api/me/avatar", expect.any(Object)));
    expect(container.querySelector("[data-fan-avatar] img")).toBeNull();
    fireEvent.focus(window);
    await waitFor(() => expect(passportReads).toBe(2));
    expect(history).toBeInTheDocument();
    await act(async () => { finish(Response.json({ passport: { ...detail, firstReaction: { ...detail.firstReaction, mintStatus: "minted", txHash: tx } } })); });
    expect(await within(history).findByText("기록 등록이 완료됐어요")).toBeInTheDocument();
    expect(within(history).getByRole("link")).toHaveAttribute("href", `${explorerBaseUrl}/tx/${tx}`);
    fireEvent.keyDown(history, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(await screen.findByRole("link", { name: /^1\s*스탬프$/ })).toHaveAttribute("href", "#mission-book");
  });

  it("preserves an archived LIVE title without exposing a dead detail link", async () => {
    const archivedContext = {
      sourceType: "live_reservation",
      sourceId: "99999999-9999-4999-8999-999999999998",
      live: { slug: "archived-live", title: "지난 KARA LIVE", linkable: false },
    };
    const activities = [{
      id: "77777777-7777-4777-8777-777777777778",
      type: "reservation",
      occurredAt: "2026-07-21T00:00:00.000Z",
      points: 1,
      stampId: stamps[1].id,
      context: archivedContext,
      display: { type: "라이브 예약" },
    }];
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      passport: {
        ...passport,
        stamps: [{ ...stamps[1], context: archivedContext }],
        activities,
        progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false },
        nextBenefit: null,
      },
    })));
    render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);

    expect(await screen.findByText("지난 KARA LIVE")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "지난 KARA LIVE" })).not.toBeInTheDocument();
  });

  it("renders the authoritative owner, Level progress and next locked benefit", async () => {
    const detail = {
      ...passport,
      owner: { nickname: "눈부신팬" },
      stamps,
      activities: [],
      progress: {
        currentScore: 15,
        currentLevel: "Silver",
        nextLevel: "Gold",
        nextThreshold: 50,
        remainingPoints: 35,
        percent: 30,
        maxed: false,
      },
      nextBenefit: {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        slug: "special-wallpaper",
        title: "스페셜 디지털 배경화면",
        state: "locked",
        eligibilityLabel: "Fan Score 50점 달성",
        minimumScore: 50,
        minimumLevel: "Gold",
        requiredStampType: null,
        requiredActivityType: null,
        missingConditions: [{ type: "score", current: 15, required: 50 }],
      },
    };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/me/avatar") {
        return Response.json({ avatar: { initialCharacterId: "star-cream", characterId: "heart-pink", source: "character", hasImage: false, revision: 2 } });
      }
      return Response.json({ passport: detail });
    });
    vi.stubGlobal("fetch", fetcher);
    render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);

    expect(await screen.findByLabelText("FAN NAME: 눈부신팬")).toHaveTextContent("눈부신팬");
    expect(screen.getByRole("link", { name: "KARA 최애 페이지 보기" })).toHaveAttribute("href", "/kara?locale=ko");
    await waitFor(() => {
      expect(fetcher).toHaveBeenCalledWith("/api/me/avatar", expect.objectContaining({ cache: "no-store" }));
    });
    // No stage projection: the card names the tier only and draws no next-step bar (BUGS-1846: no point fallback).
    expect(screen.queryByRole("progressbar", { name: /다음 등급/ })).toBeNull();
    expect(screen.getByRole("heading", { name: "다음 혜택: 스페셜 디지털 배경화면" })).toBeInTheDocument();
    expect(screen.getByText("팬 점수: 현재 15 / 필요 50")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /혜택 확인하기/ })).toHaveAttribute(
      "href",
      `/benefits/${detail.nextBenefit.id}?locale=ko`,
    );
  });

  it.each([
    ["ko", "application_selection", "지금 참여할 수 있어요."],
    ["en", "application_selection", "You can participate now."],
    ["ko", "direct_claim", "지금 받을 수 있어요."],
  ] as const)("uses allocation-specific ready copy in %s for %s", async (selectedLocale, allocationMode, readyCopy) => {
    locale = selectedLocale;
    const detail = {
      ...passport,
      stamps: [],
      activities: [],
      progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false },
      nextBenefit: {
        id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
        slug: allocationMode === "direct_claim" ? "special-wallpaper" : "fan-event-entry",
        title: "추천 혜택",
        state: "eligible",
        allocationMode,
        applicationStatus: null,
        eligibilityLabel: "별도 조건 없음",
        minimumScore: 0,
        minimumLevel: "Bronze",
        requiredStampType: null,
        requiredActivityType: null,
        missingConditions: [],
      },
    };
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) =>
      String(input) === "/api/me/avatar"
        ? new Response(null, { status: 503 })
        : Response.json({ passport: detail }),
    ));

    render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);

    expect(await screen.findByText(readyCopy)).toBeInTheDocument();
  });

  it("shows nearest-stage progress and keeps the next tier goal in Passport details", async () => {
    const stageProgress = {
      policyVersion: 2,
      current: { key: "gold-2", tier: "Gold", subdivision: 2, rank: 5, minimumScore: 70 },
      next: { key: "gold-3", tier: "Gold", subdivision: 3, rank: 6, minimumScore: 95 },
      remaining: 15,
      progressPercent: 40, unit: "points" as const,
    };
    const fetcher = vi.fn(async (input: RequestInfo | URL) => String(input) === "/api/me/avatar"
      ? new Response(null, { status: 503 })
      : Response.json({ passport: {
        ...passport,
        score: { points: 80, level: "Gold", stageProgress },
        display: { ...passport.display, level: "골드" },
        stamps: [], activities: [],
        progress: { currentScore: 80, currentLevel: "Gold", nextLevel: "Platinum", nextThreshold: 120, remainingPoints: 40, percent: 66, maxed: false },
        nextBenefit: null,
      } }));
    vi.stubGlobal("fetch", fetcher);
    const { container } = render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);

    // 지금 등급과 다음 단계는 위 여권 카드 한 곳에만 있다(아래 등급 여정은 길과 숫자만).
    expect(await screen.findByText("골드 Ⅱ")).toBeInTheDocument();
    expect(screen.getAllByText("골드 Ⅲ까지 15점")).toHaveLength(1);
    expect(screen.queryByText("내 팬 등급 골드 Ⅱ")).not.toBeInTheDocument();
    expect([...container.querySelectorAll("img")].some((image) => decodeURIComponent(image.src).includes("/emblem-v2/badge/gold-2.webp"))).toBe(true);
    expect(fetcher.mock.calls.some(([url]) => String(url) === `/api/passports/${passport.id}?locale=ko&tierStages=1`)).toBe(true);
  });

  it("opens Passport details as one MY passport card that holds the mission book after the passport facts", async () => {
    vi.stubGlobal("fetch", vi.fn(async (input: RequestInfo | URL) => String(input) === "/api/me/avatar"
      ? new Response(null, { status: 503 })
      : Response.json({ passport: { ...passport, mint: { status: "queued", txHash: null, tokenId: null }, stamps: [], activities: [], nextBenefit: null } })));
    const { container } = render(<PassportDetailScreen id={passport.id} explorerBaseUrl={explorerBaseUrl} />);

    await waitFor(() => expect(container.querySelector("[data-passport-book-card]")).not.toBeNull());
    const card = container.querySelector("[data-passport-book-card]")!;
    const book = container.querySelector("[data-passport-book]");
    // 12/12 한 화면 요약: 상세 맨 위는 여권 카드 하나이고, 덕질 기록 장은 그 카드 안 여권 정보 줄 다음에 이어진다(카드 안 카드 없음).
    expect(container.querySelectorAll("[data-passport-book-card]")).toHaveLength(1);
    expect(book).not.toBeNull();
    expect(card.contains(book)).toBe(true);
    expect(card.querySelector("[data-passport-data]")!.compareDocumentPosition(book!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(card.querySelector("[data-passport-data]")).not.toBeNull();
    expect(screen.queryByText("기록 등록 정보")).not.toBeInTheDocument();
  });

  it("links the masked Stamp transaction to the validated GIWA Sepolia Explorer URL", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ stamp: stampDetail }), { status: 200 })));
    render(<StampDetailScreen id={stampDetail.id} explorerBaseUrl={explorerBaseUrl} />);
    const summary = await screen.findByText("기록 등록 정보");
    const disclosure = summary.closest("details");
    expect(disclosure).not.toHaveAttribute("open");
    fireEvent.click(summary);
    const transactionLink = screen.getByRole("link", {
      name: `등록 기록 ${mint.txHash}, 등록 기록을 새 탭에서 열기`,
    });
    expect(transactionLink).toHaveTextContent("0xaaaaaa…aaaaaa");
    expect(transactionLink).not.toHaveTextContent(mint.txHash);
    expect(transactionLink).toHaveAttribute("href", `${explorerBaseUrl}/tx/${mint.txHash}`);
    expect(transactionLink).toHaveAttribute("target", "_blank");
    expect(transactionLink).toHaveAttribute("rel", "noreferrer");
    expect(screen.queryByText(/wallet/i)).not.toBeInTheDocument();
  });

  it("uses the same Explorer transaction-link contract on Passport details", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      passport: {
        ...passport,
        stamps: [],
        activities: [],
        progress: { currentScore: 15, currentLevel: "Silver", nextLevel: "Gold", nextThreshold: 50, remainingPoints: 35, percent: 30, maxed: false },
        nextBenefit: null,
      },
    })));
    render(<PassportDetailScreen id={passport.id} explorerBaseUrl={`${explorerBaseUrl}/`} />);

    const summary = await screen.findByText("기록 등록 정보");
    fireEvent.click(summary);
    expect(screen.getByRole("link", {
      name: `등록 기록 ${mint.txHash}, 등록 기록을 새 탭에서 열기`,
    })).toHaveAttribute("href", `${explorerBaseUrl}/tx/${mint.txHash}`);
  });

  it("keeps a processing transaction hash as text without linking to Explorer", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      stamp: { ...stampDetail, mint: { status: "processing", txHash: mint.txHash, tokenId: null } },
    })));
    render(<StampDetailScreen id={stampDetail.id} explorerBaseUrl={explorerBaseUrl} />);

    fireEvent.click(await screen.findByText("기록 등록 정보"));
    expect(screen.getByText(maskedHash(mint.txHash))).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /등록 기록을 새 탭에서 열기/ })).not.toBeInTheDocument();
  });

  it.each([
    {
      name: "an insecure Explorer URL",
      explorer: "http://sepolia-explorer.giwa.io",
      transactionHash: mint.txHash,
    },
    {
      name: "an invalid transaction hash",
      explorer: explorerBaseUrl,
      transactionHash: "0x1234",
    },
  ])("renders the transaction as text without an external link for $name", async ({ explorer, transactionHash }) => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      stamp: { ...stampDetail, mint: { ...mint, txHash: transactionHash } },
    })));
    render(<StampDetailScreen id={stampDetail.id} explorerBaseUrl={explorer} />);

    fireEvent.click(await screen.findByText("기록 등록 정보"));
    expect(screen.getByText(maskedHash(transactionHash))).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /등록 기록을 새 탭에서 열기/ })).not.toBeInTheDocument();
  });

  it("renders no transaction link when the transaction hash is null", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      stamp: { ...stampDetail, mint: { ...mint, txHash: null } },
    })));
    render(<StampDetailScreen id={stampDetail.id} explorerBaseUrl={explorerBaseUrl} />);

    fireEvent.click(await screen.findByText("기록 등록 정보"));
    expect(screen.queryByText("등록 기록")).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /등록 기록을 새 탭에서 열기/ })).not.toBeInTheDocument();
  });

  it("provides an English transaction-link name with the full hash and new-tab purpose", async () => {
    locale = "en";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ stamp: stampDetail })));
    render(<StampDetailScreen id={stampDetail.id} explorerBaseUrl={explorerBaseUrl} />);

    fireEvent.click(await screen.findByText("Record registration details"));
    expect(screen.getByRole("link", {
      name: `Registration record ${mint.txHash}, open registration record in a new tab`,
    })).toHaveTextContent("0xaaaaaa…aaaaaa");
  });

  it("keeps archived LIVE context in Stamp facts without a public link", async () => {
    const archivedStamp = {
      ...stampDetail,
      activity: {
        ...stampDetail.activity,
        type: "reservation",
        context: {
          sourceType: "live_reservation",
          sourceId: "99999999-9999-4999-8999-999999999998",
          live: { slug: "archived-live", title: "지난 KARA LIVE", linkable: false },
        },
        display: { type: "라이브 예약" },
      },
      type: "reservation",
      display: { ...stampDetail.display, type: "라이브 예약" },
    };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ stamp: archivedStamp })));
    render(<StampDetailScreen id={stampDetail.id} explorerBaseUrl={explorerBaseUrl} />);

    expect(await screen.findByText("지난 KARA LIVE")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "지난 KARA LIVE" })).not.toBeInTheDocument();
  });

  it("renders an intercepted Stamp in an accessible adaptive overlay and closes with history", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ stamp: stampDetail }), { status: 200 })));
    render(<StampDetailOverlay id={stampDetail.id} explorerBaseUrl={explorerBaseUrl} />);

    expect(await screen.findByRole("dialog", { name: "스탬프 상세" })).toBeInTheDocument();
    fireEvent.click(screen.getByText("기록 등록 정보"));
    expect(screen.getByRole("link", {
      name: `등록 기록 ${mint.txHash}, 등록 기록을 새 탭에서 열기`,
    })).toHaveAttribute("href", `${explorerBaseUrl}/tx/${mint.txHash}`);
    const close = await screen.findByRole("button", { name: "상세 닫기" });
    fireEvent.click(close);
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("uses a full-height Bottom Sheet contract for an intercepted Stamp on mobile", async () => {
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ stamp: stampDetail }), { status: 200 })));
    render(<StampDetailOverlay id={stampDetail.id} explorerBaseUrl={explorerBaseUrl} />);

    const overlay = await screen.findByRole("dialog", { name: "스탬프 상세" });
    await waitFor(() => expect(overlay).toHaveAttribute("data-variant", "bottom-sheet"));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("announces an intercepted Stamp overlay in English", async () => {
    locale = "en";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      stamp: {
        ...stampDetail,
        activity: { ...stampDetail.activity, display: { type: "Fan Verification" } },
        display: { type: "Fan Verification", mintStatus: "Issued" },
      },
    })));
    render(<StampDetailOverlay id={stampDetail.id} explorerBaseUrl={explorerBaseUrl} />);

    expect(await screen.findByRole("dialog", { name: "Stamp details" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Close details" })).toBeInTheDocument();
  });

  it("offers recovery for partial API failure and a locale-preserving retry", async () => {
    const passportResponses = [new Response(null, { status: 503 }), new Response(JSON.stringify({ passports: [] }), { status: 200 })];
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => String(input).includes("/api/community-stamps") ? Response.json({ stamps: [] }) : passportResponses.shift()!);
    vi.stubGlobal("fetch", fetchMock); render(<PassportCollectionScreen />);
    fireEvent.click(await screen.findByRole("button", { name: /다시 불러오기/ }));
    await waitFor(() => expect(fetchMock.mock.calls.filter(([input]) => String(input).includes("/api/passports"))).toHaveLength(2));
    expect(await screen.findByRole("heading", { name: "아직 발급된 패스포트가 없어요." })).toBeInTheDocument();
  });
});
