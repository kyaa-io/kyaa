import { z } from "zod";

/**
 * 지난 이벤트 목록(대표 11/28 195106). 날짜·그림·공개 근거가 있는 수치는 여기에 두고, 참여 수와
 * 이동 주소는 서버(`/api/past-events`)가 실제 기록에서 준다. 행사를 더할 때는 공개 근거(공지·게시물)가 있어야 한다.
 */
export const PAST_EVENT_KEYS = ["fanpage-likes", "x-open", "runmusic", "kyaa-wave", "kyaa-wave-fanpage", "elina-banksy"] as const;
export type PastEventKey = (typeof PAST_EVENT_KEYS)[number];

export const PAST_EVENT_METRICS = ["entrants", "participants", "likes", "winners", "guests", "instagramLikes", "instagramComments"] as const;
export type PastEventMetricKind = (typeof PAST_EVENT_METRICS)[number];
export type PastEventMetric = Readonly<{ kind: PastEventMetricKind; value: number }>;

/** 인스타 게시물의 좋아요·댓글 수를 공개 페이지에서 확인한 날. 화면에 기준일로 함께 적는다. */
export const INSTAGRAM_COUNTS_AS_OF = "2026.11.28";
const ELINA_BANKSY_INSTAGRAM = [{ kind: "instagramLikes", value: 16000 }, { kind: "instagramComments", value: 152 }] as const;
const CHANGHA_RUNMUSIC_INSTAGRAM = [{ kind: "instagramLikes", value: 14000 }, { kind: "instagramComments", value: 113 }] as const;

/** 카드 위 실제 사진·포스터. 둘 이상이면 가로로 나란히 한 칸에 붙인다. `position`은 `object-position`(얼굴·글자가 남는 초점). */
export type PastEventImage = Readonly<{ src: string; position?: string }>;

/** 그 이벤트의 바이럴 숏츠. 숏츠 보기(`/shorts`)가 재생하는 영상이면 `viewerVideoId`를 채우고, 아니면 원본 게시물로 간다. */
export type PastEventViral = Readonly<{
  platform: "Instagram" | "X";
  href: string;
  /** 게시물이 스스로 밝힌 광고 표시(#광고). 광고면 측정 ID와 광고주 이름. */
  ad: Readonly<{ id: string; advertiser: string }> | null;
  viewerVideoId?: string;
}>;

export type PastEvent = Readonly<{
  key: PastEventKey;
  /** 화면 날짜(`2026.11.08`)와 정렬에 쓰는 마지막 날. */
  startsOn: string;
  endsOn: string;
  /** 이 행사의 실제 사진·포스터·화면(캐릭터·일러스트 금지, DESIGN.md "실제 이미지가 먼저"). */
  images: readonly PastEventImage[];
  /** 공개 공지·보도에서 확인한 수치. */
  facts: readonly PastEventMetric[];
  viral?: PastEventViral;
}>;

/** 관리자 배너가 아니라 코드에 고정한 광고 자리의 측정 ID. 새 ID를 넣으면 광고 보고 함수 `read_admin_ad_report`의 목록에도 넣는다(banner-ad.test가 대조한다). */
export const PAST_EVENT_AD_IDS = {
  runmusicVideo: "14a6d5cb-5faf-4a02-818e-15fe760497cf",
  inquiryStrip: "9dad1d26-e462-43e9-8b04-8905e91b3cdc",
} as const;

const IMG = "/images/";
export const PAST_EVENTS: readonly PastEvent[] = [
  // 세 크리에이터 사진 나란히. 유나 사진은 얼굴이 가로 55% 쯤이라 60%로 맞춘다(세로 칸에서는 높이에 맞춰 가로만 잘린다).
  { key: "fanpage-likes", startsOn: "2026-11-17", endsOn: "2026-11-23", images: [
    { src: `${IMG}celebrities/changha/profile-20261021.webp`, position: "50% 22%" },
    { src: `${IMG}celebrities/elina/guide-blue-beret-20260912.webp`, position: "50% 22%" },
    { src: `${IMG}celebrities/yuna/hero-editorial-portrait-20260911.webp`, position: "60% 50%" },
  ], facts: [] },
  // 그 이벤트의 키 비주얼(kyaa 하트 태그). X 게시물 캡처는 저장소에 없어 이 소재를 쓴다.
  { key: "x-open", startsOn: "2026-11-16", endsOn: "2026-11-17", images: [{ src: `${IMG}x-mission/key-visual.webp` }], facts: [] },
  // 당첨 104명 = 공개 당첨 공지(2026.10.30): 스타벅스 1만원 89명 + 안동참마요거트 15명.
  { key: "runmusic", startsOn: "2026-10-24", endsOn: "2026-10-24", images: [{ src: `${IMG}runmusic/official-brand.webp` }], facts: [{ kind: "winners", value: 104 }, CHANGHA_RUNMUSIC_INSTAGRAM[0]],
    viral: { platform: "Instagram", href: "https://www.instagram.com/reel/DebwTL8JOgz/", ad: { id: PAST_EVENT_AD_IDS.runmusicVideo, advertiser: "runmusic" } } },
  // 업계 관계자 70여 명 = 공개 보도(한국경제 2026.10.29, 공지 kyaa-wave-bloomingbit-1029).
  { key: "kyaa-wave", startsOn: "2026-10-22", endsOn: "2026-10-22", images: [{ src: `${IMG}kyaa-wave/dragon-hill-lodge-exterior.jpg` }], facts: [{ kind: "guests", value: 70 }],
    viral: { platform: "X", href: "https://x.com/kyaa_app/status/2122644458340745250", ad: null } },
  { key: "kyaa-wave-fanpage", startsOn: "2026-10-21", endsOn: "2026-10-22", images: [{ src: `${IMG}kyaa-wave/changha-landscape.webp`, position: "30% 40%" }], facts: [] },
  { key: "elina-banksy", startsOn: "2026-09-18", endsOn: "2026-10-07", images: [{ src: `${IMG}raffles/elina-prize-collection-20260912.webp` }], facts: [ELINA_BANKSY_INSTAGRAM[0]],
    viral: { platform: "Instagram", href: "https://www.instagram.com/p/Ddg0BMWky_q/", ad: null } },
];

const metric = z.object({ kind: z.enum(PAST_EVENT_METRICS), value: z.number().int().positive() });
export const pastEventsResponseSchema = z.object({
  events: z.array(z.object({
    key: z.enum(PAST_EVENT_KEYS),
    href: z.string().regex(/^\/[a-z0-9/-]*$/),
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
