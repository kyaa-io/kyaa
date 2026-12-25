import { describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  creator: { slug: "runmusic", roles: ["brand"] as string[], name: "RunMusic", summary: "Brand", image: { url: "/runmusic.jpg", alt: "RunMusic", photos: [] }, socialLinks: [] as { url: string }[], websiteUrl: null as string | null },
  listPrimaryLives: vi.fn(async () => [{ slug: "festival-live", celebritySlug: "runmusic" }]),
  redirect: vi.fn((href: string) => { throw new Error(`redirect:${href}`); }),
  challenge: vi.fn(async (): Promise<unknown> => null),
  offered: vi.fn(async () => true),
  formState: vi.fn(async () => "soon"),
  findNotice: vi.fn(async (): Promise<unknown> => null),
  raffles: vi.fn(async (): Promise<{ raffles: { status: string; entryOpensAt: string | null; entryClosesAt: string | null }[] }> => ({ raffles: [] })),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => ({ SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key" }) }));
vi.mock("@/server/data/client", () => ({ createClient: () => ({}) }));
vi.mock("@/server/wave-volunteer/volunteer-route", () => ({ readVolunteerFormState: mocks.formState, readWaveCheckinCount: async () => null }));
vi.mock("@/server/home-notice/home-notice-dependencies", () => ({ createPublicHomeNoticeRepository: () => ({ findPublished: mocks.findNotice }) }));
vi.mock("@/features/wave-volunteer/ui/wave-meeting-home", () => ({ WaveMeetingHome: function WaveMeetingHome() { return <div>Meeting home</div>; }, WaveApply: function WaveApply() { return <div>Sign-up</div>; } }));
vi.mock("@/server/fanpage/public-cheer-event", () => ({readPublicCheerEvent:vi.fn(async()=>null)}));
vi.mock("@/server/seo/public-content", () => ({ loadSeoCreator: vi.fn(async () => mocks.creator), loadSeoRaffles: mocks.raffles, offersCreatorStructuredData: mocks.offered }));
vi.mock("@/server/content/published-content-repository", () => ({ createPublishedContentRepositoryFromEnvironment: () => ({ listPrimaryLives: mocks.listPrimaryLives }) }));
vi.mock("@/components/celebrity-fan-page", () => ({ CelebrityFanPage: () => <div>Fan page</div> }));
vi.mock("@/server/rankings/jjinfan-share", () => ({ readSharedJjinfanChallenge: mocks.challenge, readJjinfanSeed: vi.fn(async () => undefined) }));
vi.mock("next/navigation", () => ({ notFound: vi.fn(() => { throw new Error("not-found"); }), redirect: mocks.redirect }));

import CelebrityPage from "./page";

describe("brand public page routing", () => {
  it.each(["raffles", "benefits"])("preserves the shared %s catalog and auth intent", async (tab) => {
    const authIntent = "11111111-1111-4111-8111-111111111111";
    await expect(CelebrityPage({ params: Promise.resolve({ slug: "runmusic" }), searchParams: Promise.resolve({ locale: "ja", tab, authIntent }) }))
      .rejects.toThrow(`redirect:/c/runmusic/raffles?locale=ja&authIntent=${authIntent}`);
  });

  it.each(["live", "media"])("loads the shared brand %s destination", async (tab) => {
    const page = await CelebrityPage({ params: Promise.resolve({ slug: "runmusic" }), searchParams: Promise.resolve({ locale: "ko", tab }) });
    expect(page.props.children[1].props.children.props.children.props).toMatchObject({
      initialTab: "board", initialBoardSection: tab,
      upcomingLive: { slug: "festival-live", celebritySlug: "runmusic" },
    });
    expect(mocks.listPrimaryLives).toHaveBeenCalledWith("ko");
  });
});

it("keeps the calendar out of search and points to the tabless page in the content language", async () => {
  const { generateMetadata } = await import("./page");
  const before = mocks.creator;
  Object.assign(mocks, { creator: { slug: "wena", roles: ["creator"], name: "We;Na", summary: "Introduction", image: { url: "/wena.jpg", alt: "We;Na" } } });
  try {
    const meta = await generateMetadata({
      params: Promise.resolve({ slug: "wena" }),
      searchParams: Promise.resolve({ locale: "ja", tab: "calendar", month: "2026-11" }),
    });
    expect(meta.robots).toMatchObject({ index: false, follow: true });
    expect(meta.alternates?.canonical).toBe("https://kyaa.io/wena?locale=en");
    expect(meta.alternates?.languages).toEqual({ ko: "https://kyaa.io/wena?locale=ko", en: "https://kyaa.io/wena?locale=en", "x-default": "https://kyaa.io/wena?locale=en" });
  } finally { Object.assign(mocks, { creator: before }); }
});

it("does not load private Wave lives or cheers into the server payload", async () => {
  mocks.listPrimaryLives.mockClear();
  const { readPublicCheerEvent } = await import("@/server/fanpage/public-cheer-event");
  vi.mocked(readPublicCheerEvent).mockClear();
  const page = await CelebrityPage({ params: Promise.resolve({ slug: "kyaa-wave-fanpage" }), searchParams: Promise.resolve({ locale: "ko", tab: "home" }) });
  expect(page.type.name).toBe("WaveAccessBoundary");
  expect(mocks.listPrimaryLives).not.toHaveBeenCalled();
  expect(readPublicCheerEvent).not.toHaveBeenCalled();
});

it("keeps round 1 out of search and link previews, and lets search find round 2", async () => {
  const { generateMetadata } = await import("./page");
  const one = await generateMetadata({ params: Promise.resolve({ slug: "kyaa-wave-fanpage" }), searchParams: Promise.resolve({ locale: "ko", round: "1" }) });
  expect(one.robots).toEqual({ index: false, follow: false });
  expect(JSON.stringify(one)).not.toContain("openGraph");
  const two = await generateMetadata({ params: Promise.resolve({ slug: "kyaa-wave-fanpage" }), searchParams: Promise.resolve({ locale: "ko", round: "2" }) });
  expect(two.robots).toMatchObject({ index: true });
});

it("opens round 2 and the sign-up to everyone, round 1 to its participants only, and the brand home on the bare address", async () => {
  mocks.listPrimaryLives.mockClear();
  mocks.findNotice.mockClear(); mocks.formState.mockClear();
  // Round 1 (12/23: a private event) stays on its address behind the check-in boundary; the home itself is the boundary's only child.
  const one = await CelebrityPage({ params: Promise.resolve({ slug: "kyaa-wave-fanpage" }), searchParams: Promise.resolve({ locale: "ko", round: "1" }) });
  expect(one.type.name).toBe("WaveAccessBoundary");
  expect(one.props).toMatchObject({ locale: "ko", stay: true });
  expect(one.props.children.type.name).toBe("WaveMeetingHome");
  expect(one.props.children.props).toMatchObject({ locale: "ko", round: 1, participation: false });
  expect(mocks.findNotice).not.toHaveBeenCalled();
  mocks.findNotice.mockResolvedValueOnce({ slug: "kyaa-wave-volunteer-2" });
  mocks.formState.mockResolvedValueOnce("open");
  const two = await CelebrityPage({ params: Promise.resolve({ slug: "kyaa-wave-fanpage" }), searchParams: Promise.resolve({ locale: "en", round: "2" }) });
  expect(two.type.name).toBe("WaveMeetingHome");
  expect(two.props).toMatchObject({ locale: "en", round: 2, formState: "open", participation: true });
  expect(mocks.findNotice).toHaveBeenCalledWith("en", "kyaa-wave-volunteer-2");
  mocks.formState.mockResolvedValueOnce("open");
  const apply = await CelebrityPage({ params: Promise.resolve({ slug: "kyaa-wave-fanpage" }), searchParams: Promise.resolve({ locale: "en", round: "2", step: "apply" }) });
  expect(apply.type.name).toBe("WaveApply");
  expect(apply.props).toEqual({ locale: "en", formState: "open" });
  for (const query of [{ tab: "friends" }, { code: "ABCD2345" }, { tab: "board", section: "media" }]) {
    const space = await CelebrityPage({ params: Promise.resolve({ slug: "kyaa-wave-fanpage" }), searchParams: Promise.resolve({ locale: "ko", ...query }) });
    expect(space.type.name).toBe("WaveAccessBoundary");
  }
  const brand = await CelebrityPage({ params: Promise.resolve({ slug: "kyaa-wave-fanpage" }), searchParams: Promise.resolve({ locale: "ko", utm_source: "kakao" }) });
  expect(brand.type.name).not.toBe("WaveAccessBoundary");
  expect(JSON.stringify(brand.props)).toContain('"brandHome":true');
  // 12/24: the first Wave render loads the page's module graph (about 0.7s alone). Under the gate's parallel load it passed the 5s default,
  // and the timed-out run kept using the shared mocks, which broke the next two tests. A long limit here keeps all three steady.
}, 30_000);

describe("profile structured data", () => {
  const profile = async (searchParams: Record<string, string>) => {
    const page = await CelebrityPage({ params: Promise.resolve({ slug: "runmusic" }), searchParams: Promise.resolve({ locale: "ja", ...searchParams }) });
    const script = page.props.children?.[0];
    return script?.props.id === "byus-creator-structured-data" ? script.props.data : null;
  };

  it("adds one ProfilePage in the content language, as an Organization for a brand, and none on the calendar tab or Wave page", async () => {
    const data = await profile({});
    expect(data).toMatchObject({ "@type": "ProfilePage", url: "https://kyaa.io/runmusic?locale=en", mainEntity: { "@type": "Organization", name: "RunMusic" } });
    expect(await profile({ tab: "calendar" })).toBeNull();
    mocks.offered.mockResolvedValueOnce(false);
    expect(await profile({})).toBeNull();
  });
});

describe("creator link preview photo", () => {
  it("previews Changha's chosen autumn portrait, not the GGGI hero (11/17)", async () => {
    const { generateMetadata } = await import("./page");
    const before = mocks.creator;
    Object.assign(mocks, { creator: { slug: "changha", roles: ["creator"], name: "창하", summary: "소개", image: { url: "/images/celebrities/changha/gggi-20261030.jpg", alt: "창하", photos: [] } } });
    try {
      const meta = await generateMetadata({ params: Promise.resolve({ slug: "changha" }), searchParams: Promise.resolve({ locale: "en" }) });
      const og = JSON.stringify(meta.openGraph);
      expect(og).toContain("profile-autumn-sharp-20261113.webp");
      expect(og).not.toContain("gggi-20261030");
    } finally { Object.assign(mocks, { creator: before }); }
  });
});

describe("jjinfan share preview", () => {
  const creator = { slug: "elina", roles: ["creator"], name: "엘리나", summary: "소개", image: { url: "/images/elina.jpg", alt: "엘리나", photos: [] } };
  it("previews the live gauge only for a share link while the challenge is on", async () => {
    const { generateMetadata } = await import("./page");
    const before = mocks.creator;
    Object.assign(mocks, { creator });
    try {
      mocks.challenge.mockResolvedValueOnce({ count: 47, target: 100, campaign: { title: "찐팬 100명", description: "같이 채워요" } });
      const shared = await generateMetadata({ params: Promise.resolve({ slug: "elina" }), searchParams: Promise.resolve({ locale: "ko", share: "jjinfan" }) });
      expect(JSON.stringify(shared.openGraph)).toContain("https://kyaa.io/share/jjinfan/elina?locale=ko&n=47");
      expect(shared.title).toBe("찐팬 100명 · 엘리나 | kyaa");
      mocks.challenge.mockClear();
      const plain = await generateMetadata({ params: Promise.resolve({ slug: "elina" }), searchParams: Promise.resolve({ locale: "ko" }) });
      expect(mocks.challenge).not.toHaveBeenCalled();
      expect(JSON.stringify(plain.openGraph)).not.toContain("/share/jjinfan/");
      mocks.challenge.mockRejectedValueOnce(new Error("db"));
      const failed = await generateMetadata({ params: Promise.resolve({ slug: "elina" }), searchParams: Promise.resolve({ locale: "ko", share: "jjinfan" }) });
      expect(failed.title).toBe("엘리나 팬페이지 | kyaa");
    } finally { Object.assign(mocks, { creator: before }); }
  });
});

describe("fan page description gifts", () => {
  const creator = { slug: "elina", roles: ["creator"], name: "엘리나", summary: "소개", image: { url: "/images/elina.jpg", alt: "엘리나", photos: [] } };
  const future = new Date(Date.now() + 86_400_000).toISOString();
  const past = new Date(Date.now() - 86_400_000).toISOString();
  const describe_ = async () => {
    const { generateMetadata } = await import("./page");
    return (await generateMetadata({ params: Promise.resolve({ slug: "elina" }), searchParams: Promise.resolve({ locale: "ko" }) })).description;
  };
  it("names gift draws only while one can still be entered", async () => {
    const before = mocks.creator;
    Object.assign(mocks, { creator });
    try {
      mocks.raffles.mockResolvedValueOnce({ raffles: [{ status: "closed", entryOpensAt: past, entryClosesAt: past }, { status: "cancelled", entryOpensAt: null, entryClosesAt: null }, { status: "open", entryOpensAt: past, entryClosesAt: past }] });
      expect(await describe_()).not.toContain("선물 응모");
      mocks.raffles.mockResolvedValueOnce({ raffles: [{ status: "closed", entryOpensAt: past, entryClosesAt: past }, { status: "open", entryOpensAt: past, entryClosesAt: future }] });
      expect(await describe_()).toContain("선물 응모");
      mocks.raffles.mockResolvedValueOnce({ raffles: [{ status: "preparing", entryOpensAt: future, entryClosesAt: null }] });
      expect(await describe_()).toContain("선물 응모");
    } finally { Object.assign(mocks, { creator: before }); }
  });
});

it("sends an old leaderboard link to the fans tab when fan pages use the group layout, and leaves it alone otherwise", async () => {
  const before = process.env.KYAA_GROUPS_ENABLED;
  try {
    process.env.KYAA_GROUPS_ENABLED = "true";
    await expect(CelebrityPage({ params: Promise.resolve({ slug: "runmusic" }), searchParams: Promise.resolve({ locale: "en", tab: "leaderboard" }) })).rejects.toThrow("redirect:/runmusic?tab=members&locale=en");
    process.env.KYAA_GROUPS_ENABLED = "false";
    mocks.redirect.mockClear();
    await CelebrityPage({ params: Promise.resolve({ slug: "runmusic" }), searchParams: Promise.resolve({ locale: "en", tab: "leaderboard" }) });
    expect(mocks.redirect).not.toHaveBeenCalled();
  } finally { process.env.KYAA_GROUPS_ENABLED = before; }
});

it("passes the 찐팬 100 flag from the server so a direct ?challenge= link opens nothing while the challenge is off", async () => {
  const keys = ["KYAA_FEATURE_JJINFAN_GAUGE", "BYUS_DATA_ENVIRONMENT"] as const;
  const before = keys.map(key => process.env[key]);
  const enabled = async () => (await CelebrityPage({ params: Promise.resolve({ slug: "runmusic" }), searchParams: Promise.resolve({ locale: "ko" }) })).props.children[1].props.children.props.children.props.jjinfanChallengeEnabled;
  try {
    delete process.env.KYAA_FEATURE_JJINFAN_GAUGE; process.env.BYUS_DATA_ENVIRONMENT = "production";
    expect(await enabled()).toBe(false);
    process.env.KYAA_FEATURE_JJINFAN_GAUGE = "false"; process.env.BYUS_DATA_ENVIRONMENT = "development";
    expect(await enabled()).toBe(false);
    delete process.env.KYAA_FEATURE_JJINFAN_GAUGE;
    expect(await enabled()).toBe(true);
    process.env.KYAA_FEATURE_JJINFAN_GAUGE = "true"; process.env.BYUS_DATA_ENVIRONMENT = "production";
    expect(await enabled()).toBe(true);
  } finally { keys.forEach((key, index) => { if (before[index] === undefined) delete process.env[key]; else process.env[key] = before[index]; }); }
});
