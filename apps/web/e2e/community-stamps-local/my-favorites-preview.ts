// Local-only synthetic owner data; renders the real MY screen without production access.
const params = new URLSearchParams(location.search);
if (["my-favorites", "my-passport-chips"].includes(params.get("view") ?? "")) {
  const entries = [
    ["aryeom", "아렴", "/images/calendar/aryeom-profile.jpg"],
    ["wena", "위나", "/images/kyaa-wave/wena-profile.webp"],
    ["yuna", "유나", "/images/calendar/yuna-portrait.jpg"],
    ["ifewknow", "이퓨", "/images/celebrities/ifewknow/hero-studio.jpg"],
    ["thisisj-official", "제희", "/images/celebrities/thisisj-official/hero-editorial-portrait-20260911.webp"],
    ["changha", "창하", "/images/celebrities/changha/portrait-20261021.webp"],
    ["elina", "엘리나", "/images/guest-home/elina-card.jpg"],
    ["jenny-jeong", "제니정", "/images/calendar/jenny-jeong-profile.jpg"],
    ["xin-group", "X:IN", "/images/celebrities/xin/hero-concept-mobile.jpg"],
    ["park-myungho", "박명호", "/images/celebrities/park-myungho/hero-portrait.jpg"],
    ["kara", "KARA", "/images/guest-home/kara-card.jpg"],
    ["katseye", "KATSEYE", "/images/celebrities/katseye/card.webp"],
    ["nchive", "NCHIVE", "/images/celebrities/nchive/official-emblem-20261014.jpg"],
    ["wena-live", "위나 LIVE", "/images/kyaa-wave/wena-profile.webp"],
    ["long-name", "Aleksandra Wiśniewska-Kowalczyk", "/images/guest-home/elina-card.jpg"],
  ];
  const passportCount = Number(params.get("passports") ?? entries.length);
  const stage = (key: string, tier: string, subdivision: number, rank: number, minimumScore: number) => ({ key, tier, subdivision, rank, minimumScore });
  const lead = params.get("lead");
  const ordered = lead ? [...entries].sort((a, b) => Number(b[0] === lead) - Number(a[0] === lead)) : entries;
  const creators = ordered.slice(0, passportCount).map(([slug, name, image], index) => ({
    celebrity: { slug, name, image, isPublic: true }, relationship: "passport",
    passport: { id: `11111111-1111-4111-8111-${String(index + 1).padStart(12, "0")}`, tier: "Silver", score: 15, remainingToNextTier: 35,
      stageProgress: { policyVersion: 3, current: stage("silver-1", "Silver", 1, 2, 0), next: stage("silver-2", "Silver", 2, 3, 0), remaining: 3, progressPercent: 0, unit: "stamps" } },
    ticketBalance: 4, firstReaction: null,
  }));
  const kinds = ["quiz", "checkin", "post", "comment", "share", "invite", "subscription", "steady_checkin", "proof"];
  const roadmap = (passportId: string) => ({ passportId, celebrityId: "22222222-2222-4222-8222-222222222222", hearts: 4, pages: [{ pageNo: 1, filled: 3, claimable: false, claimed: false, locked: false, lockedReason: null,
    slots: kinds.map((kind, index) => ({ slotNo: index + 1, kind, state: index < 3 ? "filled" : "empty", stampId: index < 3 ? `33333333-3333-4333-8333-${String(index + 1).padStart(12, "0")}` : null, clearedAt: index < 3 ? "2026-11-20T00:00:00Z" : null })) }] });
  const originalFetch = window.fetch.bind(window);
  window.fetch = (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), location.href);
    if (url.pathname === "/api/me/summary") {
      if (params.get("data") === "error") return Promise.resolve(Response.json({}, { status: 503 }));
      return Promise.resolve(Response.json({ summary: {
        profile: { nickname: params.get("nickname") ?? "별빛팬" }, creators: params.get("data") === "empty" ? [] : creators,
        live: { upcoming: [], history: [] }, rewards: { availableCount: 0, entries: 0, items: [] },
        collection: { passportCount: creators.length, stampCount: 0, collectibleCount: 0, recent: [] }, unreadNotificationCount: 0,
      } }));
    }
    if (url.pathname === "/api/me/wallet") return Promise.resolve(Response.json({ sequence: 1, points: Number(params.get("points") ?? 56), tickets: 20, policyVersion: "group-wallet-v1", pointCost: 100, writeFenced: false, attendance: { date: "2026-11-29", checkedIn: false, streak: 3, nextBonusIn: 4, days: [] } }));
    if (url.pathname === "/api/dukjil/catalog") return Promise.resolve(Response.json({ version: 1, rules: { checkin: { points: 10 } }, missionBook: null }));
    const roadmapMatch = url.pathname.match(/^\/api\/me\/passports\/([^/]+)\/roadmap$/);
    if (roadmapMatch) return Promise.resolve(Response.json(roadmap(roadmapMatch[1])));
    if (url.pathname === "/api/community-stamps") return Promise.resolve(Response.json({ stamps: [], today: "2026-10-30" }));
    if (url.pathname === "/api/me/avatar") return Promise.resolve(Response.json({ avatar: { initialCharacterId: "star-cream", characterId: "star-cream", source: "character", hasImage: false, revision: 1 } }));
    if (url.pathname.startsWith("/api/")) return Promise.resolve(Response.json({ raffles: [], count: 0, notifications: [], celebritySlugs: [] }));
    return originalFetch(input, init);
  };
}
