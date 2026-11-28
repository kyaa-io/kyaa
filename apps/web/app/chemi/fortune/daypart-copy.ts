import type { Daypart } from "@/features/chemi/ui/result/daypart-note";
import ko from "@/features/chemi/i18n/locales/ko/chemi.json";
import { band } from "./result-copy";
import type { FortuneCharacterId } from "./lines";

type Band = ReturnType<typeof band>;

/**
 * 오전·오후·밤 칸에서 그 시간이 되면 열리는 '지금 시간대 한마디'(CHEMI-DAYPART-1128).
 * 시간대 3 × 그 시간대 점수대 3 × 말투 4 = 36문장. 점수·한 줄 풀이는 처음부터 보이고, 이 문장만 그 시간에 열린다.
 * 말투는 features/chemi/persona.ts 대로다: 창하 장난스럽게 챙기는 반말, 유나 마음을 짚고 구체적으로 제안하는 반말,
 * 엘리나 다정하게 건네는 반존대(기본 요체, 사전 daypart* 가 원본), 도사 하오체.
 * 같은 틀을 돌려 쓰지 않는다: 문장마다 상황이 다르고, 돈·결제 이야기는 넣지 않는다(K-b528db).
 */
const changha: Record<Daypart, Record<Band, string>> = {
  morning: {
    high: "아침부터 기세가 좋은데? 오늘 제일 미루고 싶던 일을 지금 먼저 해치워 봐. 해 놓고 나면 하루가 가벼워.",
    mid: "아직 시동 거는 시간이야. 이불 밖으로 나와서 물 한 잔 마시고 제일 쉬운 일부터 건드려 봐. 속도는 점심 지나서 내도 안 늦어.",
    low: "아침이 좀 뻑뻑하지? 오늘은 그게 정상이야. 준비만 끝내 놓고 나가 봐, 급한 건 오후의 네가 할 거야.",
  },
  afternoon: {
    high: "지금 사람 복이 붙었어. 답장 미뤄 둔 사람 있으면 이때 보내 봐. 의외로 반가워할걸?",
    mid: "점심 먹고 눈이 감기는 시간이지? 이럴 땐 십 분 걷고 와. 돌아와서 한 가지만 끝내면 충분해.",
    low: "새 약속은 지금 안 잡는 게 이득이야. 부탁받으면 '저녁에 알려 줄게'라고 해 둬. 그 말이 방패야.",
  },
  night: {
    high: "하루 마감하기 딱 좋은 시간이야. 오늘 제일 웃겼던 일을 떠올려 봐. 그걸 친구한테 얘기하면 오늘 밤 성공이야.",
    mid: "저녁밥 먹었으면 반은 한 거야. 내일 입을 옷이랑 가방만 미리 꺼내 놔. 아침의 네가 나한테 고마워할걸.",
    low: "오늘 밤은 화면 밝기부터 낮춰. 속상한 일을 지금 곱씹으면 손해야. 따뜻한 물로 씻고 일찍 누워, 내일 얘기하자.",
  },
};

const yuna: Record<Daypart, Record<Band, string>> = {
  morning: {
    high: "지금 머리가 맑아. 미루던 연락이나 서류 중에 제일 귀찮은 걸 골라서 끝내. 점심 전에 끝나면 오후가 달라져.",
    mid: "아직 몸이 덜 깼지? 그래서 아침엔 계획보다 순서를 정해. 쉬운 것, 중간, 어려운 것 순으로 적어 봐.",
    low: "마음이 급하면 실수가 나. 나가기 전에 지갑, 열쇠, 충전기부터 확인해. 큰 결정은 점심 이후로 넘겨.",
  },
  afternoon: {
    high: "지금 말이 잘 먹혀. 부탁이나 제안은 이 시간에 해. 상대 눈 보고 짧게 말하면 돼.",
    mid: "집중이 끊기면 자리를 바꿔. 창가나 복도에서 이십 분 일하면 다시 붙어. 메신저 알림은 그동안 꺼 둬.",
    low: "지금은 예민한 말이 오가기 쉬워. 답장은 한 번 읽고 십 분 뒤에 보내. 상대 말투에 기분이 상했으면 그 이유부터 적어 봐.",
  },
  night: {
    high: "하루가 잘 접히는 시간이야. 오늘 잘한 일 세 개를 적어 둬. 내일 아침에 그걸 읽으면 시작이 쉬워져.",
    mid: "자기 전 한 시간은 정리에 써. 책상 위, 가방 속, 사진첩 중에 한 군데를 골라서 비워. 개운해야 잠이 와.",
    low: "지금 기분이 가라앉는 건 피곤해서야. 판단은 내일로 미뤄. 씻고 불 끄는 게 오늘 할 수 있는 최선이야.",
  },
};

const dosa: Record<Daypart, Record<Band, string>> = {
  morning: {
    high: "맑은 기운이 도는 아침이오. 미뤄 둔 어려운 일을 이 시간에 들이대 보시오. 해가 높아지기 전에 끝나리다.",
    mid: "해가 오르는 중이니 기운도 따라 오르오. 물 한 잔 마시고 손에 익은 일부터 잡으시오. 급히 달릴 때는 아니오.",
    low: "아침 기운이 아직 고르지 않소. 길을 나서기 전에 소지품과 약속부터 살피시오. 중요한 결정은 해가 중천에 뜬 뒤에 내리시오.",
  },
  afternoon: {
    high: "낮 기운이 사람 쪽으로 흐르오. 청할 것이 있거든 이 시간에 말을 건네 보시오. 좋은 답이 돌아오리다.",
    mid: "해가 기울기 시작하면 정신도 흩어지기 쉽소. 자리에서 일어나 바람을 쐬고 오시오. 돌아오면 일이 다시 잡히리다.",
    low: "이 시간의 약속은 뒤틀리기 쉽소. 새 약속은 받아 두기만 하고 답은 저녁에 하시오. 말을 아끼는 것이 복이오.",
  },
  night: {
    high: "저녁 기운이 따뜻하오. 오래 못 만난 이에게 안부를 전하기에 좋은 때이오. 짧은 글 한 줄이면 족하오.",
    mid: "하루를 접는 시간이오. 내일 쓸 물건을 미리 챙겨 두고 등불을 일찍 낮추시오. 그러면 아침이 가벼우리다.",
    low: "밤 기운이 무겁소. 속을 끓이는 일이 있어도 오늘은 묻어 두시오. 따뜻한 물로 몸을 풀고 일찍 눕는 것이 약이오.",
  },
};

const levelName = { high: "High", mid: "Mid", low: "Low" } as const;
const periodName = { morning: "Morning", afternoon: "Afternoon", night: "Night" } as const;

/** 사전 키. 엘리나(한국어)와 한국어 밖 모든 언어가 이 키로 읽는다. */
export const daypartKey = (period: Daypart, score: number) =>
  `daypart${periodName[period]}${levelName[band(score)]}` as `daypart${(typeof periodName)[Daypart]}${(typeof levelName)[Band]}`;

/** 한국어 한마디. 엘리나는 사전(ko)이 원본이고 나머지 셋은 위 표다. */
export function daypartLine(period: Daypart, score: number, character: FortuneCharacterId) {
  if (character === "elina") return ko.readingUi[daypartKey(period, score)];
  return { changha, yuna, dosa }[character][period][band(score)];
}

export const koreanDaypartLines = { changha, yuna, dosa };
