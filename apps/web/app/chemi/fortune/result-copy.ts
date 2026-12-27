import { pillarLabel } from "@/app/chemi/saju/terms-i18n";
import type { AppLocale } from "@/i18n/locales";
import type { FortuneCharacterId } from "./lines";
import { branchHanja, branches, stemHanja, stems } from "../saju/chart";
import type { Branch, Stem } from "../saju/chart";
/**
 * 결과 화면의 풀이 문장. 풀이 표(AS-TX)가 들어오기 전까지 쓰는 임시 문장이며,
 * 점수 구간(높음 80+ / 보통 65~79 / 낮음)과 12운성·12신살 이름으로만 고른다.
 */
export type Band = "high" | "mid" | "low";
export const band = (score: number): Band =>
  score >= 80 ? "high" : score >= 65 ? "mid" : "low";

export const fieldNotes: Record<string, Record<Band, string>> = {
  fandom: {
    high: "혼자 깊이 팔수록 즐거운 날. 지난 무대 직캠 정주행에 딱이에요.",
    mid: "보고 싶던 영상을 하나만 골라 보세요. 천천히 즐기면 충분해요.",
    low: "오늘은 새 떡밥보다 좋아하던 무대를 다시 보는 게 편해요.",
  },
  people: {
    high: "선배나 윗사람이 먼저 손을 내밀어요. 반갑게 받아 주세요.",
    mid: "말이 잘 통하는 사람과 짧게 이야기해 보세요.",
    low: "말을 조금 아끼세요. 오늘은 듣는 쪽이 편해요.",
  },
  work: {
    high: "배우고 정리하는 일이 잘 붙어요. 미뤄 둔 자료 정리에 좋아요.",
    mid: "하던 일을 차근차근 이어 가면 무난해요.",
    low: "새 일을 벌이기보다 하던 일의 마무리에 힘을 쓰세요.",
  },
  rest: {
    high: "컨디션이 좋은 날이에요. 가벼운 산책이 잘 맞아요.",
    mid: "오후에 몸이 처지기 쉬워요. 따뜻한 차 한 잔 마시며 쉬어 가세요.",
    low: "무리하지 말고 일찍 쉬세요. 잠이 제일 좋은 약이에요.",
  },
  love: {
    high: "먼저 다가가도 좋은 날이에요. 마음을 짧게 전해 보세요.",
    mid: "먼저 연락하기보다 오는 연락에 다정하게 답하면 충분해요.",
    low: "오해가 생기기 쉬워요. 중요한 말은 내일로 미루세요.",
  },
  money: {
    high: "작은 이득이 따라와요. 그래도 큰 결제는 하루 묵혀 두세요.",
    mid: "들어올 돈보다 나갈 돈이 먼저 보여요. 장바구니는 하루 묵혀 두세요.",
    low: "충동 결제를 조심하세요. 오늘은 지갑을 닫아 두는 쪽이 이득이에요.",
  },
};

export const periodNotes: Record<"morning" | "afternoon" | "night", Record<Band, string>> = {
  morning: {
    high: "급한 일부터 끝내기 좋아요",
    mid: "가벼운 일부터 천천히 시작하세요",
    low: "서두르지 말고 준비부터 하세요",
  },
  afternoon: {
    high: "사람을 만나 이야기하기 좋아요",
    mid: "집중이 흐려져요. 짧게 나눠서 하세요",
    low: "무리한 약속은 피하세요",
  },
  night: {
    high: "미뤄 둔 일을 몰아서 끝내기 좋은 시간",
    mid: "하루를 조용히 정리하기 좋은 시간",
    low: "일찍 쉬는 게 이득인 시간",
  },
};

export const periodHours = { morning: "5~11시", afternoon: "11~17시", night: "17~23시" } as const;

export const flowNotes: Record<string, string> = {
  "쉬어 가는 날": "속도를 줄여도 괜찮은 날이에요. 오늘은 쉬어 가는 것도 일이에요.",
  "조심하면 괜찮은 날": "한 번 더 살피면 무난하게 지나가요. 서두르지 않으면 실수가 줄어요.",
  "무난한 날": "큰일 없이 편안하게 흘러가요. 하던 대로 하면 충분해요.",
  "좋은 날": "나를 도와주는 기운이 들어오는 날이에요. 받는 것에 익숙하지 않다면 오늘은 고맙다고 하고 그냥 받아 두세요.",
  "아주 좋은 날": "하고 싶던 일을 오늘 꺼내 보세요. 흐름이 먼저 길을 열어 줘요.",
};

export const stageNotes: Record<string, [string, string]> = {
  장생: ["새로 시작하는 자리", "처음 해 보는 일에 운이 붙어요. 작게 시작해 보세요."],
  목욕: ["마음이 들뜨는 자리", "기분 따라 움직이기 쉬워요. 선택은 한 번 더 살피세요."],
  관대: ["단정히 갖추는 자리", "겉모습과 준비가 잘 먹혀요. 사람 앞에 설 일에 좋아요."],
  건록: ["제 몫을 해내는 자리", "내 힘으로 해내는 일이 잘 풀려요."],
  제왕: ["기운이 가장 센 자리", "힘이 넘쳐요. 밀어붙이기 전에 한 번만 양보하세요."],
  쇠: ["한 김 빠지는 자리", "새로 벌이기보다 하던 걸 다듬을 때 결과가 좋아요. 속도보다 마무리에 힘을 쓰세요."],
  병: ["힘이 조금 처지는 자리", "무리하지 말고 컨디션부터 챙기세요."],
  사: ["멈춰서 비우는 자리", "끝내야 할 일을 정리하기 좋아요."],
  묘: ["안으로 갈무리하는 자리", "겉으로 드러내기보다 모아 두는 쪽이 이득이에요."],
  절: ["끊고 새로 잇는 자리", "지난 일을 놓으면 새 흐름이 들어와요."],
  태: ["조용히 품는 자리", "아직 드러나지 않은 아이디어를 키워 보세요."],
  양: ["천천히 자라는 자리", "당장 결과가 없어도 괜찮아요. 꾸준함이 쌓여요."],
};

type FortuneVoice = "changha" | "elina" | "yuna" | "dosa";
type Period = keyof typeof periodNotes;

const casualPeriods: Record<Period, Record<Band, string>> = {
  morning: { high: "급한 일부터 끝내기 좋아", mid: "가벼운 일부터 천천히 시작해", low: "서두르지 말고 준비부터 해" },
  afternoon: { high: "사람을 만나 이야기하기 좋아", mid: "집중이 흐려지면 짧게 나눠서 해", low: "무리한 약속은 피해" },
  night: { high: "미뤄 둔 일 몰아서 끝내기 좋은 시간", mid: "하루를 조용히 정리하기 좋은 시간", low: "일찍 쉬기 좋은 시간" },
};
const casualStages: Record<string, string> = {
  장생: "처음 해 보는 일에 운이 붙어. 작게 시작해 봐.", 목욕: "마음이 들뜨면 선택을 한 번 더 살펴봐.",
  관대: "준비한 게 빛나는 날이야. 사람 앞에 서기 좋아.", 건록: "네 힘으로 해내는 일이 잘 풀려.",
  제왕: "힘이 넘쳐. 밀어붙이기 전에 한 번만 양보해.", 쇠: "하던 걸 다듬을 때 결과가 좋아. 마무리에 힘을 써.",
  병: "무리하지 말고 컨디션부터 챙겨.", 사: "끝내야 할 일을 정리하기 좋아.",
  묘: "지금은 모아 두는 편이 좋아.", 절: "지난 일을 놓으면 새 흐름이 들어와.",
  태: "아직 꺼내지 않은 아이디어를 키워 봐.", 양: "당장 결과가 없어도 괜찮아. 꾸준함이 쌓여.",
};
const dosaPeriods: Record<Period, Record<Band, string>> = {
  morning: { high: "급한 일부터 끝내기 좋소", mid: "가벼운 일부터 시작하시오", low: "서두르지 말고 준비부터 하시오" },
  afternoon: { high: "사람을 만나 이야기하기 좋소", mid: "집중이 흐려지면 짧게 나누시오", low: "무리한 약속은 피하시오" },
  night: { high: "좋아하는 것을 몰아 보기 좋소", mid: "하루를 조용히 정리하시오", low: "오늘은 일찍 쉬시오" },
};
const dosaStages: Record<string, string> = {
  장생: "새 일에 운이 붙으니 작게 시작하시오.", 목욕: "마음이 들뜨면 선택을 한 번 더 살피시오.",
  관대: "준비한 것이 빛나니 사람 앞에 서기 좋소.", 건록: "그대 힘으로 하는 일이 잘 풀리오.",
  제왕: "힘이 넘치니 밀어붙이기 전에 양보하시오.", 쇠: "하던 일을 다듬고 마무리에 힘을 쓰시오.",
  병: "무리하지 말고 몸부터 챙기시오.", 사: "끝내야 할 일을 정리하기 좋소.",
  묘: "지금은 모아 두는 편이 좋소.", 절: "지난 일을 놓으면 새 흐름이 들어오.",
  태: "아직 꺼내지 않은 생각을 키워 보시오.", 양: "당장 결과가 없어도 꾸준함이 쌓이오.",
};
export function periodLine(period: Period, level: Band, character: FortuneVoice) {
  const table = { changha: casualPeriods, yuna: casualPeriods, elina: periodNotes, dosa: dosaPeriods };
  return table[character][period][level];
}
export function stageLine(stage: string, character: FortuneVoice) {
  if (character === "elina") return stageNotes[stage]?.[1];
  return (character === "dosa" ? dosaStages : casualStages)[stage];
}

export const spiritNotes: Record<string, [string, string]> = {
  겁살: ["부딪히기 쉬운 기운", "의견이 갈리기 쉬워요. 한 박자 늦춰 말하세요."],
  재살: ["새는 것을 막는 기운", "물건이나 돈을 흘리기 쉬워요. 소지품을 한 번 더 보세요."],
  천살: ["하늘이 정해 주는 기운", "내 뜻대로만 되지 않아요. 흐름에 맡기면 편해요."],
  지살: ["움직이기 시작하는 기운", "이동하거나 자리를 옮길 일에 좋아요."],
  년살: ["사람 눈에 띄는 기운", "나서는 자리에서 매력이 살아나요."],
  월살: ["메마르기 쉬운 기운", "힘이 빠질 수 있어요. 쉬는 시간을 미리 정하세요."],
  망신살: ["말과 행동이 드러나는 기운", "말실수만 조심하면 무난해요."],
  장성살: ["앞에 나서는 기운", "이끌거나 발표하는 일에 좋아요."],
  반안살: ["안정되고 편안한 기운", "익숙한 사람과 익숙한 일이 잘 맞아요."],
  역마살: ["움직이게 되는 기운", "이동이 많은 날이에요. 일정에 여유를 두세요."],
  육해살: ["작은 걸림이 생기는 기운", "사소한 어긋남은 웃어 넘기면 지나가요."],
  화개살: ["혼자 깊이 몰두하는 기운", "공부·취미에 집중이 잘 돼요. 사람 많은 자리보다 조용한 자리가 편한 날이에요."],
};

const spiritSpeech: Record<string, [string, string]> = {
  겁살: ["의견이 갈리면 한 박자 늦춰 말해.", "의견이 갈리면 한 박자 늦춰 말하시오."],
  재살: ["물건을 두고 가기 쉬워. 소지품을 다시 봐.", "물건을 두고 가기 쉬우니 소지품을 다시 보시오."],
  천살: ["뜻대로 안 풀리면 흐름에 맡겨 봐.", "뜻대로 안 풀리면 흐름에 맡겨 보시오."],
  지살: ["이동하거나 자리를 옮기기 좋아.", "이동하거나 자리를 옮기기 좋소."],
  년살: ["사람들 앞에 서면 매력이 살아나.", "사람들 앞에 서면 매력이 살아나오."],
  월살: ["기운이 빠질 수 있어. 쉴 시간을 미리 정해.", "기운이 빠질 수 있으니 쉴 시간을 미리 정하시오."],
  망신살: ["말실수만 조심하면 무난해.", "말실수만 조심하면 무난하오."],
  장성살: ["앞장서거나 발표하기 좋아.", "앞장서거나 발표하기 좋소."],
  반안살: ["익숙한 사람과 익숙한 일이 잘 맞아.", "익숙한 사람과 익숙한 일이 잘 맞소."],
  역마살: ["이동이 많은 날이야. 일정에 여유를 둬.", "이동이 많으니 일정에 여유를 두시오."],
  육해살: ["조금 어긋나도 웃어넘기면 지나가.", "조금 어긋나도 웃어넘기면 지나가오."],
  화개살: ["조용한 자리에서 공부나 취미에 집중하기 좋아.", "조용한 자리에서 공부나 취미에 집중하기 좋소."],
};

export function spiritLine(spirit: string, character: FortuneVoice) {
  if (character === "elina") return spiritNotes[spirit]?.[1];
  return spiritSpeech[spirit]?.[character === "dosa" ? 1 : 0];
}

/** 한국 날짜 2026.11.19 — 시안과 같은 점 표기. Node·브라우저의 로캘 구분자와 무관하게 고정한다. */
export function kstDate(at: number = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Seoul",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(at);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}.${part("month")}.${part("day")}`;
}

export function kstWeekday(locale: string, at: number = Date.now()) {
  return new Intl.DateTimeFormat(locale, { timeZone: "Asia/Seoul", weekday: "short" }).format(at);
}

/**
 * 공유 카드(PNG)의 날짜 줄: 선택 언어 형식의 한국 날짜 + 요일(ko "2026년 11월 19일 (목)", en "Thu, November 19, 2026").
 * 태국어 등의 기본 달력(불기)을 쓰지 않고 화면의 날짜와 같은 양력 연도로 맞춘다.
 */
export function kstDateLine(locale: string, at: number = Date.now()) {
  return new Intl.DateTimeFormat(locale, {
    timeZone: "Asia/Seoul",
    calendar: "gregory",
    year: "numeric",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(at);
}

/**
 * 공유 카드 사진. 화면의 작은 동그라미 사진(176px)은 1080px 카드에 늘리면 뿌예져서, 같은 최애의 더 큰 원본에서 뽑은 것을 쓴다.
 * 엘리나·유나는 지금 쓰는 사진과 같은 원본(엘리나 3072×4096, 유나 1122×1402)에서 뽑았고, 창하는 저장소에 있는 가장 큰 같은 사진(1080×720)의
 * 가운데를 720×720 정사각으로 잘라 둔 것이다. 카드 그리기(save-result-image.tsx)는 900px 사진 칸에 맞추되 원본의 1.25배까지만 늘린다
 * (창하 720 → 900). 도사는 운세 최애 고르기에서 빠져 있고 같은 그림의 큰 원본도 없어, 원래 아바타(176px)를 1.25배(220px)까지만 그린다.
 */
export const fortuneShareArt = (character: FortuneCharacterId) =>
  character === "dosa" ? "/chemi/fortune/avatar-dosa-v1.jpg" : `/chemi/fortune/share-${character}-v1.webp`;

/** 저장된 한국 날짜(YYYY-MM-DD)를 그날 한낮의 시각으로 바꾼다. 없으면 지금. */
export function kstDayStart(day?: string) {
  return day ? Date.parse(`${day}T12:00:00+09:00`) : Date.now();
}

/**
 * 결과 머리의 한 줄 제목(시안 04-3 · 01 '누군가 먼저 도와주는 날'). 오늘 일진이 내 일간에게 무엇인지(십신)로 고르고,
 * 쉬어 가는 날(50~59)은 쉬는 것을 권하는 말로 쓴다(04-3 · 12). 말투 없이 표 원문 쪽이다.
 */
const tenGodHeadlines: Record<string, string> = {
  비견: "내 편이 곁에 있는 날",
  겁재: "내 몫을 먼저 챙길 날",
  식신: "좋아하는 일에 손이 가는 날",
  상관: "하고 싶은 말이 많아지는 날",
  편재: "뜻밖의 기회가 지나가는 날",
  정재: "차곡차곡 쌓이는 날",
  편관: "해야 할 일이 몰려오는 날",
  정관: "순서대로 하면 되는 날",
  편인: "혼자 생각이 깊어지는 날",
  정인: "누군가 먼저 도와주는 날",
};
export const restHeadline = "속도를 줄여야 오래 가는 날";
export function dayHeadline(tenGod: string, grade: string) {
  if (grade === "쉬어 가는 날") return restHeadline;
  return tenGodHeadlines[tenGod] ?? null;
}

/** 일진 이름(갑진)을 선택 언어로. 사주 용어 표(terms-i18n.ts) 하나를 같이 쓴다. */
export const localizedDayPillar = (locale: string, pillar: string) => pillarLabel(pillar, locale as AppLocale);
