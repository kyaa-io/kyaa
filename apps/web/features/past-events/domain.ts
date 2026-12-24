import { z } from "zod";

/**
 * 지난 이벤트 목록(대표 11/28 195106). 날짜·그림·공개 근거가 있는 수치는 여기에 두고, 참여 수와
 * 이동 주소는 서버(`/api/past-events`)가 실제 기록에서 준다. 행사를 더할 때는 공개 근거(공지·게시물)가 있어야 한다.
 */
export const PAST_EVENT_KEYS = ["signup-raffle", "fanpage-likes", "x-open", "runmusic", "kyaa-wave", "kyaa-wave-fanpage", "elina-banksy"] as const;
export type PastEventKey = (typeof PAST_EVENT_KEYS)[number];

export const PAST_EVENT_METRICS = ["entrants", "participants", "likes", "winners", "guests", "instagramLikes", "instagramComments"] as const;
export type PastEventMetricKind = (typeof PAST_EVENT_METRICS)[number];
export type PastEventMetric = Readonly<{ kind: PastEventMetricKind; value: number }>;

/**
 * 행사의 공지 주소 이름. 공지는 환경마다 이름이 달라 카드는 공개된 첫 공지를 연다.
 * 카드에서 뺀 것 가운데 공지 본문에 없는 것(티켓 판매처·장소·인스타 좋아요 수)은 이 공지 화면이 제목 아래에 적는다(제보 199410, `PastEventFacts`).
 */
export const PAST_EVENT_NOTICES: Readonly<Record<PastEventKey, readonly string[]>> = {
  "signup-raffle": [],
  "fanpage-likes": [],
  "x-open": [],
  runmusic: ["event-runmusic-winners", "runmusic-winner-notice"],
  "kyaa-wave": ["kyaa-wave-bloomingbit-1029", "event-kyaa-wave-rsvp-closed"],
  "kyaa-wave-fanpage": ["event-kyaa-wave-fanpage"],
  "elina-banksy": ["event-elina-banksy"],
};

/** 인스타 게시물의 좋아요·댓글 수를 공개 페이지에서 확인한 날. 화면에 기준일로 함께 적는다. */
export const INSTAGRAM_COUNTS_AS_OF = "2026.11.28";
const ELINA_BANKSY_INSTAGRAM = [{ kind: "instagramLikes", value: 16000 }, { kind: "instagramComments", value: 152 }] as const;
const CHANGHA_RUNMUSIC_INSTAGRAM = [{ kind: "instagramLikes", value: 14000 }, { kind: "instagramComments", value: 113 }] as const;

/** 카드 위 실제 사진·포스터. 둘 이상이면 가로로 나란히 한 칸에 붙인다. `position`은 `object-position`(얼굴·글자가 남는 초점). */
export type PastEventImage = Readonly<{ src: string; position?: string }>;

export type PastEvent = Readonly<{
  key: PastEventKey;
  /** 화면 날짜(`2026.11.08`)와 정렬에 쓰는 마지막 날. */
  startsOn: string;
  endsOn: string;
  /** 이 행사의 실제 사진·포스터·화면(캐릭터·일러스트 금지, DESIGN.md "실제 이미지가 먼저"). */
  images: readonly PastEventImage[];
  /** 공개 자료 또는 행사 기록에서 확인한 수치. */
  facts: readonly PastEventMetric[];
}>;

/** 관리자 배너가 아니라 코드에 고정한 광고 자리의 측정 ID. 새 ID를 넣으면 광고 보고 함수 `read_admin_ad_report`의 목록에도 넣는다(banner-ad.test가 대조한다). */
export const PAST_EVENT_AD_IDS = {
  runmusicVideo: "14a6d5cb-5faf-4a02-818e-15fe760497cf",
  inquiryStrip: "9dad1d26-e462-43e9-8b04-8905e91b3cdc",
} as const;

const IMG = "/images/";
// 카드 표지는 가장 넓은 칸의 2배 화면(1200px)에 맞춘 사본을 쓴다(images/event-covers/*-w1200.webp). 원본(1,200~1,920px)을 63~198px 칸에 그대로 넣어 홈이 1MB 넘게 더 받았다.
export const PAST_EVENTS: readonly PastEvent[] = [
  // 신규 가입 래플(KYAA 래플, 12/13 23:59 KST 마감). 이름은 제보 196513 "신규가입 400$ 이벤트". 경품은 US$400 Visa 기프트카드 17명(공개 안내 그대로)이라 수는 서버가 세지 않는다.
  { key: "signup-raffle", startsOn: "2026-11-10", endsOn: "2026-12-13", images: [{ src: `${IMG}event-covers/signup-raffle-home-b-w1200.webp`, position: "50% 50%" }], facts: [] },
  // 세 크리에이터 사진 나란히. 유나 사진은 얼굴이 가로 55% 쯤이라 60%로 맞춘다(세로 칸에서는 높이에 맞춰 가로만 잘린다).
  { key: "fanpage-likes", startsOn: "2026-11-17", endsOn: "2026-11-23", images: [
    { src: `${IMG}event-covers/changha-profile-20261021-w1200.webp`, position: "50% 22%" },
    { src: `${IMG}event-covers/elina-guide-blue-beret-20260912-w1200.webp`, position: "50% 22%" },
    { src: `${IMG}event-covers/yuna-hero-editorial-portrait-20260911-w1200.webp`, position: "60% 50%" },
  ], facts: [] },
  // 그 이벤트의 키 비주얼(kyaa 하트 태그). X 게시물 캡처는 저장소에 없어 이 소재를 쓴다.
  { key: "x-open", startsOn: "2026-11-16", endsOn: "2026-11-17", images: [{ src: `${IMG}event-covers/x-mission-key-visual-w1200.webp` }], facts: [] },
  // 당첨 104명 = 공개 당첨 공지(2026.10.30): 스타벅스 1만원 89명 + 안동참마요거트 15명.
  { key: "runmusic", startsOn: "2026-10-24", endsOn: "2026-10-24", images: [{ src: `${IMG}runmusic/official-brand.webp` }], facts: [{ kind: "winners", value: 104 }, CHANGHA_RUNMUSIC_INSTAGRAM[0]] },
  // RSVP 참석 84명(2026.12.08 사용자 확정).
  { key: "kyaa-wave", startsOn: "2026-10-22", endsOn: "2026-10-22", images: [{ src: `${IMG}event-covers/kyaa-wave-dragon-hill-lodge-exterior-w1200.webp` }], facts: [{ kind: "guests", value: 84 }] },
  { key: "kyaa-wave-fanpage", startsOn: "2026-10-21", endsOn: "2026-10-22", images: [{ src: `${IMG}event-covers/kyaa-wave-changha-landscape-w1200.webp`, position: "30% 40%" }], facts: [] },
  { key: "elina-banksy", startsOn: "2026-09-18", endsOn: "2026-10-07", images: [{ src: `${IMG}event-covers/raffles-elina-prize-collection-20260912-w1200.webp` }], facts: [ELINA_BANKSY_INSTAGRAM[0]] },
];

/**
 * 굿즈 탭의 '출연 숏츠·릴스'(제보 196513, 196554 "크리에이터가 모델로서 인스타나 유튜브로 광고하는 숏츠·릴스"). 크리에이터의 브랜드 광고 및 제보 #731에서 지정한 뱅크시 행사 게시물을 공개 썸네일과 함께 둔다.
 * 썸네일은 크리에이터 본인 인스타 게시물의 공개 화면이다(JKENT 계약, 결정 L143). 광고(#광고) 게시물은 측정 ID와 광고주를 함께 둔다.
 */
export type ShowcaseShort = Readonly<{
  key: string;
  /** 출연한 크리에이터. 이름은 `creatorName`이 선택 언어로 준다. */
  creator: Readonly<{ slug: string }>;
  /** 이 영상이 나온 행사. 제목·날짜를 지난 이벤트 카드와 같은 말로 쓴다. */
  eventKey: PastEventKey;
  href: string;
  image: string;
  format?: "carousel";
  ad: Readonly<{ id: string; advertiser: string }> | null;
}>;
export const SHOWCASE_SHORTS: readonly ShowcaseShort[] = [
  { key: "changha-runmusic", creator: { slug: "changha" }, eventKey: "runmusic", href: "https://www.instagram.com/reel/DebwTL8JOgz/", image: `${IMG}past-events/reel-changha-runmusic-20261202.webp`, ad: { id: PAST_EVENT_AD_IDS.runmusicVideo, advertiser: "runmusic" } },
  { key: "elina-banksy", creator: { slug: "elina" }, eventKey: "elina-banksy", href: "https://www.instagram.com/p/Ddg0BMWky_q/?img_index=1", image: `${IMG}past-events/elina-banksy-instagram-20261208.webp`, format: "carousel", ad: null },
];

/**
 * 협찬 브랜드. 공개 공지나 광고 게시물에 이름이 나온 브랜드만, 저장소에 있는 그 브랜드의 로고·공식 그림으로 둔다.
 * `role`: `prize`는 크리에이터 행사의 경품 협찬, `appeared`는 크리에이터가 출연한 광고,
 * `advertiser`는 홈 광고 자리에 나온 브랜드(한 줄은 그 광고와 같은 브랜드 원문, copy.ts `sponsorBrandLine`).
 */
type SponsorBrandBase = Readonly<{
  key: string;
  name: string;
  /** 사이트 안 주소면 그대로, https 면 새 창(외부 링크). */
  href: string;
  logo: string;
}>;
export type SponsorBrand = SponsorBrandBase & (
  | Readonly<{ role: "prize" | "appeared"; creator: Readonly<{ slug: string }> }>
  | Readonly<{ role: "advertiser" }>
);
export const SPONSOR_BRANDS: readonly SponsorBrand[] = [
  { key: "beepio", name: "beepio", href: "https://beepio.cc/", logo: `${IMG}raffles/beepio-wordmark.svg`, role: "prize", creator: { slug: "elina" } },
  { key: "runmusic", name: "RUN&MUSIC", href: "/connect/runmusic", logo: `${IMG}runmusic/official-brand.webp`, role: "appeared", creator: { slug: "changha" } },
  // 로고: 칠사 공식 사이트 원본 PNG(홈 광고 배너와 같은 출처, FB-1710-AD-BANNERS). 주소도 홈 광고와 같다.
  { key: "chillsa", name: "CHILLSA", href: "https://chillsa.co.kr/", logo: `${IMG}brands/chillsa-wordmark.png`, role: "advertiser" },
];

export const PAST_EVENT_STATUSES = ["live", "done"] as const;
export type PastEventStatus = (typeof PAST_EVENT_STATUSES)[number];

const metric = z.object({ kind: z.enum(PAST_EVENT_METRICS), value: z.number().int().positive() });
export const pastEventsResponseSchema = z.object({
  events: z.array(z.object({
    key: z.enum(PAST_EVENT_KEYS),
    href: z.string().regex(/^\/[a-z0-9/-]*$/),
    /** 마지막 날(한국 시간 자정까지)이 지나지 않았으면 `live`. */
    status: z.enum(PAST_EVENT_STATUSES),
    /** 서버가 기록에서 센 참여 수. 0이면 보내지 않는다. */
    count: metric.nullable(),
  })),
  /** 목록에 따로 없는 마감 럭키드로우·등록한 지난 회차. */
  others: z.array(z.object({
    key: z.string(),
    title: z.string(),
    closesAt: z.iso.datetime({ offset: true }),
    image: z.string().nullable(),
    resultPath: z.string().regex(/^\/(?:notices\/[a-z0-9-]+|c\/[a-z0-9-]+\/raffles\/[a-f0-9-]+)$/i).nullable(),
  })),
});
export type PastEventsResponse = z.infer<typeof pastEventsResponseSchema>;
