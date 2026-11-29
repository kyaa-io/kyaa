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

export type PastEvent = Readonly<{
  key: PastEventKey;
  /** 화면 날짜(`2026.11.08`)와 정렬에 쓰는 마지막 날. */
  startsOn: string;
  endsOn: string;
  art: string;
  /** 그림 뒤 옅은 색과 글 판 색. 그림 카드 안에서만 쓴다. */
  tone: Readonly<{ backdrop: string; panel: string }>;
  /** 공개 공지·보도에서 확인한 수치. */
  facts: readonly PastEventMetric[];
}>;

export const PAST_EVENTS: readonly PastEvent[] = [
  { key: "fanpage-likes", startsOn: "2026-11-17", endsOn: "2026-11-23", art: "/images/past-events/fanpage-likes.webp", tone: { backdrop: "#fff0f6", panel: "#ffd3e4" }, facts: [] },
  { key: "x-open", startsOn: "2026-11-16", endsOn: "2026-11-17", art: "/images/past-events/x-open.webp", tone: { backdrop: "#fff9e3", panel: "#ffeaa8" }, facts: [] },
  // 당첨 104명 = 공개 당첨 공지(2026.10.30): 스타벅스 1만원 89명 + 안동참마요거트 15명.
  { key: "runmusic", startsOn: "2026-10-24", endsOn: "2026-10-24", art: "/images/past-events/runmusic.webp", tone: { backdrop: "#fff3ea", panel: "#ffd9bd" }, facts: [{ kind: "winners", value: 104 }, CHANGHA_RUNMUSIC_INSTAGRAM[0]] },
  // 업계 관계자 70여 명 = 공개 보도(한국경제 2026.10.29, 공지 kyaa-wave-bloomingbit-1029).
  { key: "kyaa-wave", startsOn: "2026-10-22", endsOn: "2026-10-22", art: "/images/past-events/kyaa-wave.webp", tone: { backdrop: "#eef6ff", panel: "#cbe4ff" }, facts: [{ kind: "guests", value: 70 }] },
  { key: "kyaa-wave-fanpage", startsOn: "2026-10-21", endsOn: "2026-10-22", art: "/images/past-events/wave-fanpage.webp", tone: { backdrop: "#edf9f2", panel: "#c9ecd8" }, facts: [] },
  { key: "elina-banksy", startsOn: "2026-09-18", endsOn: "2026-10-07", art: "/images/past-events/elina-banksy.webp", tone: { backdrop: "#fdeef0", panel: "#f5c9d0" }, facts: [ELINA_BANKSY_INSTAGRAM[0]] },
];

export type BrandVideoKey = "elina-banksy-live" | "changha-runmusic" | "gggi-changha" | "na-pd-wave";
export type BrandVideo = Readonly<{
  key: BrandVideoKey;
  platform: "Instagram" | "X" | "kyaa";
  href: string;
  image: string;
  /** 게시물이 스스로 밝힌 광고 표시(#광고). */
  ad: boolean;
  metrics: readonly PastEventMetric[];
}>;

/** 크리에이터(유리창) 콜라보·브랜드 라이브·인스타 홍보물. 공개 게시물만 둔다. */
export const BRAND_VIDEOS: readonly BrandVideo[] = [
  { key: "elina-banksy-live", platform: "Instagram", href: "https://www.instagram.com/p/Ddg0BMWky_q/", image: "/images/past-events/video/elina-banksy.webp", ad: false, metrics: ELINA_BANKSY_INSTAGRAM },
  { key: "changha-runmusic", platform: "Instagram", href: "https://www.instagram.com/reel/DebwTL8JOgz/", image: "/images/past-events/video/changha-runmusic.webp", ad: true, metrics: CHANGHA_RUNMUSIC_INSTAGRAM },
  { key: "na-pd-wave", platform: "X", href: "https://x.com/kyaa_app/status/2122644458340745250", image: "/images/past-events/video/na-pd-wave.webp", ad: false, metrics: [] },
  { key: "gggi-changha", platform: "kyaa", href: "/gggi", image: "/images/past-events/video/gggi-changha.webp", ad: false, metrics: [] },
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
