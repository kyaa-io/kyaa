/**
 * 오늘의 운세를 점신 수준으로 구체적으로 풀어 주는 문장 표(CHEMI-FORTUNE-DEPTH-1128).
 * 분야마다 '언제·무엇을' 한 문장, 시간대 칸 아래 행운·쉬는 시간 한 문장, 총운 끝의 가장 좋은·낮은 분야와 행운 시간, 행운의 코디.
 * 모두 서버가 준 점수·행운 값으로만 고르고, 풀이에 없는 날짜·금액·사람은 만들지 않는다.
 * 최애 말투는 depth.ts 와 같다: 창하·유나 반말, 엘리나 해요체(다정하게 말을 건넴), 도사 하오체.
 */
import type { FortuneCharacterId } from "./lines";
import type { FortuneField } from "./depth";
import { band, type Band } from "./result-copy";

type Voice = FortuneCharacterId | "plain";
type Period = "morning" | "afternoon" | "night";
type Hour = { start: number; end: number } | null;
type Fields = Record<FortuneField, number>;

const bandOf = (score: number): Band => band(score);

/** 분야 한 칸의 구체적인 한 문장(언제 무엇을 하면 좋은지). 점수 구간 × 최애 말투. */
const fieldTipTable: Record<FortuneCharacterId, Record<FortuneField, Record<Band, string>>> = {
  changha: {
    fandom: {
      high: "밤에 영상 틀기 전에 알림부터 꺼. 방해 없이 정주행해야 제맛이지.",
      mid: "점심 먹고 10분 짬 내서 봐. 그 정도면 딱 좋아.",
      low: "오늘은 구독 목록 정리하는 날로 치자. 새로 볼 건 내일 봐도 돼.",
    },
    people: {
      high: "오후에 먼저 안부 던져 봐. 답장도 금방 올 거야.",
      mid: "단톡방엔 이모티콘 하나로 인사해. 존재감은 그걸로 충분해.",
      low: "약속은 잡지 말고, 보내기 전에 메시지를 한 번 더 읽어. 오늘은 말보다 글이 안전해.",
    },
    work: {
      high: "오전에 제일 귀찮은 일부터 처리해. 점심 전에 끝나면 오후는 공짜야.",
      mid: "할 일 목록에서 제일 쉬운 것부터 지워 봐. 지우다 보면 속도가 붙어.",
      low: "마감부터 확인하고, 급하지 않은 건 내일 칸으로 옮겨.",
    },
    rest: {
      high: "점심 뒤에 15분 걸어 봐. 저녁 컨디션이 확 달라져.",
      mid: "물 한 컵 더 마시고 어깨 한 번 돌려. 별거 아닌데 오후가 달라져.",
      low: "자기 전에 화면은 일찍 꺼. 자정 전에 눕는 게 오늘의 미션이야.",
    },
    love: {
      high: "저녁에 짧게 안부를 보내. 길게 쓰면 오히려 부담이야.",
      mid: "답장은 바로 하고 말투는 다정하게. 이모티콘 하나 얹으면 완벽해.",
      low: "서운한 말은 메모장에 적어 두고 내일 다시 읽어. 그때 보내도 안 늦어.",
    },
    money: {
      high: "사고 싶은 건 장바구니에 담고 저녁까지 기다려 봐. 그래도 갖고 싶으면 그때 사.",
      mid: "구독 목록을 훑어봐. 모르는 게 하나는 나올걸?",
      low: "카드는 지갑 깊숙이 넣어 둬. 꺼내기 귀찮으면 안 사게 되거든.",
    },
  },
  elina: {
    fandom: {
      high: "밤에 좋아하는 무대를 틀어 놓고 쉬어 봐요. 하루가 예쁘게 마무리돼요.",
      mid: "점심시간에 짧은 영상을 보면 기분이 가벼워질 거예요.",
      low: "오늘은 새 영상 대신 저장해 둔 걸 열어 봐요. 익숙한 게 위로가 돼요.",
    },
    people: {
      high: "오후에 먼저 인사를 건네 봐요. 반가워하는 사람이 많을 거예요.",
      mid: "단톡방에는 짧은 한마디면 충분해요. 오늘은 그 정도가 어울려요.",
      low: "약속은 가볍게 미뤄도 괜찮아요. 오늘은 혼자 있는 시간이 도움이 돼요.",
    },
    work: {
      high: "오전에 중요한 일부터 시작해 봐요. 집중이 오래 이어질 거예요.",
      mid: "할 일을 세 줄로 적어 두고 위에서부터 해 봐요. 마음이 한결 가벼워져요.",
      low: "급한 것만 먼저 정리해요. 나머지는 내일의 나에게 맡겨도 괜찮아요.",
    },
    rest: {
      high: "점심 뒤에 가볍게 걸어 봐요. 몸이 가벼워지는 게 느껴질 거예요.",
      mid: "틈틈이 물을 챙겨 마셔요. 오후에 덜 지쳐요.",
      low: "저녁에는 따뜻한 물로 씻고 일찍 누워요. 오늘은 잠이 제일 잘 듣는 약이에요.",
    },
    love: {
      high: "저녁에 안부를 짧게 전해 봐요. 마음이 닿을 거예요.",
      mid: "오는 연락에는 다정하게 답해 줘요. 그것만으로도 분위기가 따뜻해져요.",
      low: "마음이 상했다면 답장은 잠시 미뤄 둬요. 내일 읽으면 느낌이 달라질 거예요.",
    },
    money: {
      high: "사고 싶은 게 있다면 저녁까지 기다려 봐요. 그때도 마음이 같으면 괜찮아요.",
      mid: "구독 목록을 한 번 살펴봐요. 빠져나가는 돈이 의외로 보일 거예요.",
      low: "오늘은 쇼핑 앱을 닫아 둬요. 구경만 해도 충분해요.",
    },
  },
  yuna: {
    fandom: {
      high: "밤에 한 시간을 정해 놓고 몰아 봐. 시간을 정하면 더 재밌어.",
      mid: "점심 뒤에 10분 정도 봐. 길게 잡으면 오히려 부담돼.",
      low: "새로 나온 건 내일 확인해. 오늘은 저장해 둔 재생목록으로 충분해.",
    },
    people: {
      high: "오후에 연락 한 통을 먼저 돌려. 오래 못 본 사람이 좋아.",
      mid: "단톡방에서는 필요한 말만 해. 오늘은 그게 제일 깔끔해.",
      low: "약속은 짧게 잡고 헤어질 시간을 미리 정해. 무리하면 뒤끝이 남아.",
    },
    work: {
      high: "오전에 제일 어려운 일을 끝내. 나머지는 오후에 가볍게 가.",
      mid: "할 일을 세 개로 줄여서 적어. 다 못 해도 세 개는 해냈다는 기분이 중요해.",
      low: "급한 것만 골라서 하고 퇴근 시간은 지켜. 남은 건 내일 해도 돼.",
    },
    rest: {
      high: "점심 뒤에 20분 걸어. 오후 집중이 달라질 거야.",
      mid: "한 시간마다 의자에서 일어나. 스트레칭 30초면 충분해.",
      low: "카페인은 오후부터 줄이고 밤에는 화면을 일찍 꺼. 오늘은 수면이 먼저야.",
    },
    love: {
      high: "저녁에 안부 한 줄 보내. 길게 쓰지 말고 짧게 끝내.",
      mid: "답장은 평소보다 한 줄 더 다정하게 써. 그 한 줄이 차이를 만들어.",
      low: "서운한 건 바로 말하지 말고 정리해서 내일 말해. 말이 덜 날카로워져.",
    },
    money: {
      high: "사고 싶은 건 저녁까지 보류해. 그때도 필요하면 사.",
      mid: "이번 주 지출을 훑어서 줄일 항목 한 가지를 찾아. 작은 것부터 해 봐.",
      low: "오늘은 쇼핑 앱을 홈 화면에서 치워 둬. 눌러 볼 기회를 없애는 게 제일 확실해.",
    },
  },
  dosa: {
    fandom: {
      high: "밤에 방해받지 않을 때를 정해 두고 몰아 보시오. 즐거움이 배가 되오.",
      mid: "점심 뒤 잠깐 짬을 내어 보시오. 짧아도 마음이 풀리오.",
      low: "새것은 접어 두고 즐겨 찾던 것을 다시 꺼내 보시오. 익숙함이 약이오.",
    },
    people: {
      high: "오후에 먼저 안부를 건네시오. 귀한 인연이 이어지오.",
      mid: "여럿 앞에서는 말을 줄이고 필요한 이에게만 건네시오.",
      low: "약속은 가볍게 하고 일찍 파하시오. 오늘은 홀로 지내는 편이 낫소.",
    },
    work: {
      high: "오전에 가장 어려운 일을 먼저 하시오. 오후가 한결 가벼울 것이오.",
      mid: "할 일을 세 가지로 추려 위에서부터 하시오. 쌓인 근심이 줄어드오.",
      low: "급한 일만 가려 끝내고 나머지는 내일로 미루시오.",
    },
    rest: {
      high: "점심 뒤 가볍게 걸으시오. 기운이 맑아지오.",
      mid: "한 시진마다 자리에서 일어나 몸을 푸시오.",
      low: "저녁에는 따뜻한 물로 몸을 데우고 일찍 누우시오.",
    },
    love: {
      high: "저녁에 짧은 안부를 전하시오. 마음이 닿을 것이오.",
      mid: "오는 연락에는 다정히 답하시오. 그것이면 족하오.",
      low: "서운함은 하룻밤 재운 뒤 말하시오. 말이 한결 부드러워지오.",
    },
    money: {
      high: "사고 싶은 것은 저녁까지 두고 보시오. 그때도 필요하면 사도 늦지 않소.",
      mid: "구독한 것들을 한 번 살피시오. 새는 돈이 보일 것이오.",
      low: "오늘은 쇼핑 앱을 닫아 두시오. 지키는 것도 버는 것이오.",
    },
  },
};

/** 분야 칸의 구체적인 한 문장. 최애 없이 안내하는 말투(plain)는 해요체인 엘리나 표를 쓴다. */
export function fortuneFieldTip(field: FortuneField, score: number, voice: Voice) {
  return fieldTipTable[voice === "plain" ? "elina" : voice][field][bandOf(score)];
}

export const periodRanges: Record<Period, [number, number]> = { morning: [5, 11], afternoon: [11, 17], night: [17, 23] };
const inPeriod = (period: Period, hour: Hour) =>
  Boolean(hour) && hour!.start >= periodRanges[period][0] && hour!.start < periodRanges[period][1];

const hourNote: Record<FortuneCharacterId, { lucky: (range: string) => string; rest: (range: string) => string }> = {
  changha: {
    lucky: (range) => `행운의 시간 ${range}가 여기 들어 있어. 중요한 건 이때 해!`,
    rest: (range) => `쉬어야 하는 시간 ${range}도 여기야. 이때는 힘 빼.`,
  },
  elina: {
    lucky: (range) => `행운의 시간 ${range}가 이 안에 있어요. 중요한 일은 그때 해 봐요.`,
    rest: (range) => `쉬면 좋은 시간 ${range}도 이 안에 있어요. 그때는 힘을 빼도 괜찮아요.`,
  },
  yuna: {
    lucky: (range) => `행운의 시간 ${range}가 여기 있어. 중요한 건 그때 해.`,
    rest: (range) => `쉬는 게 좋은 시간 ${range}도 여기 있어. 그때는 무리하지 마.`,
  },
  dosa: {
    lucky: (range) => `행운의 시각 ${range}가 이 안에 있소. 중요한 일은 그때 하시오.`,
    rest: (range) => `쉬어야 할 시각 ${range}도 이 안에 있소. 그때는 힘을 빼시오.`,
  },
};
const hourRange = (hour: NonNullable<Hour>) => `${hour.start}~${hour.end}시`;

/** 시간대 칸 아래 한 문장: 행운·쉬는 시간이 그 시간대 안에 있을 때만 나온다. 시간대 한마디(daypart-copy)는 따로 있다. */
export function fortunePeriodHours(period: Period, luck: { luckyHour: Hour; restHour: Hour }, voice: Voice) {
  const speaker = voice === "plain" ? "elina" : voice;
  const lines: string[] = [];
  if (inPeriod(period, luck.luckyHour)) lines.push(hourNote[speaker].lucky(hourRange(luck.luckyHour!)));
  if (inPeriod(period, luck.restHour)) lines.push(hourNote[speaker].rest(hourRange(luck.restHour!)));
  return lines.join(" ");
}

const fieldNames: Record<FortuneField, string> = {
  fandom: "덕질",
  people: "사람",
  work: "일·학업",
  rest: "건강·쉼",
  love: "애정",
  money: "금전",
};
const fieldOrder: readonly FortuneField[] = ["fandom", "people", "work", "rest", "love", "money"];

/** 여섯 분야 중 가장 높은·낮은 분야(점수가 같으면 앞 분야). 모두 같으면 null. */
export function extremeFields(fields: Fields) {
  const highest = fieldOrder.reduce((a, b) => (fields[b] > fields[a] ? b : a));
  const lowest = fieldOrder.reduce((a, b) => (fields[b] < fields[a] ? b : a));
  return highest === lowest || fields[highest] === fields[lowest] ? null : { highest, lowest };
}

const bestWorst: Record<Voice, (best: string, worst: string) => string> = {
  plain: (best, worst) => `오늘 가장 잘 풀리는 분야는 ${best}이에요. ${worst}은 힘을 덜 써도 돼요.`,
  changha: (best, worst) => `오늘 제일 잘 풀리는 건 ${best}이야. ${worst}은 힘 빼고 가자.`,
  elina: (best, worst) => `오늘은 ${best}이 가장 잘 풀려요. ${worst}은 힘을 빼고 가도 괜찮아요.`,
  yuna: (best, worst) => `제일 잘 풀리는 건 ${best}이야. ${worst}은 오늘 기대를 낮춰.`,
  dosa: (best, worst) => `오늘은 ${best}이 가장 잘 풀리오. ${worst}은 힘을 덜 쓰시오.`,
};
const luckyHourLine: Record<Voice, (range: string, rest: string | null) => string> = {
  plain: (range, rest) => `행운의 시간은 ${range}예요.${rest ? ` ${rest}에는 쉬어 가요.` : ""}`,
  changha: (range, rest) => `행운의 시간은 ${range}야.${rest ? ` ${rest}에는 쉬어.` : ""}`,
  elina: (range, rest) => `행운의 시간은 ${range}예요.${rest ? ` ${rest}에는 쉬어 가요.` : ""}`,
  yuna: (range, rest) => `행운의 시간은 ${range}야.${rest ? ` ${rest}에는 쉬어.` : ""}`,
  dosa: (range, rest) => `행운의 시각은 ${range}이오.${rest ? ` ${rest}에는 쉬어 가시오.` : ""}`,
};

/** 총운 끝에 덧붙이는 두 줄: 가장 높은·낮은 분야, 행운의 시간(쉬는 시간이 있으면 함께). */
export function fortuneOverview(fields: Fields, luck: { luckyHour: Hour; restHour: Hour }, voice: Voice) {
  const extreme = extremeFields(fields);
  const lines: string[] = [];
  if (extreme) lines.push(bestWorst[voice](fieldNames[extreme.highest], fieldNames[extreme.lowest]));
  if (luck.luckyHour)
    lines.push(luckyHourLine[voice](hourRange(luck.luckyHour), luck.restHour ? hourRange(luck.restHour) : null));
  return lines.join(" ");
}

/** 받침 있는 말 뒤의 을/를. */
const object = (word: string) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code <= 11171 && code % 28 === 0 ? `${word}를` : `${word}을`;
};
const coordi: Record<Voice, (color: string, item: string, direction: string) => string> = {
  plain: (color, item, direction) =>
    `오늘은 ${color} 계열로 입으면 기분이 좋아져요. ${object(item)} 곁에 두고, ${direction}쪽 자리를 고르면 더 편해요.`,
  changha: (color, item, direction) =>
    `오늘은 ${color} 계열로 입어 봐. ${object(item)} 챙기면 더 좋고, 앉을 자리는 ${direction}쪽이 편해.`,
  elina: (color, item, direction) =>
    `오늘은 ${color} 계열로 입으면 기분이 좋아질 거예요. ${object(item)} 곁에 두고, ${direction}쪽 자리를 골라 봐요.`,
  yuna: (color, item, direction) =>
    `${color} 계열로 입어. ${object(item)} 가방에 넣고, 자리는 ${direction}쪽으로 잡아.`,
  dosa: (color, item, direction) =>
    `오늘은 ${color} 계열의 옷이 어울리오. ${object(item)} 곁에 두고 ${direction}쪽 자리를 고르시오.`,
};

/** 행운의 코디 한 단락: 오늘의 색·소품·방향을 한 문장으로 묶는다. 값은 서버가 준 한국어 낱말. */
export function fortuneCoordi(luck: { color: string; item: string; direction: string }, voice: Voice) {
  return coordi[voice](luck.color, luck.item, luck.direction);
}

/** 한국어가 아닌 언어: 12개 언어 사전(readingUi)의 같은 구성 문장을 쓴다. 최애 말투 없이 같은 뜻을 안내한다. */
export type Say = (key: string, values?: Record<string, string | number>) => string;

const areaWord: Record<FortuneField, string> = { fandom: "Fandom", people: "People", work: "Work", rest: "Rest", love: "Love", money: "Money" };
const bandWord: Record<Band, string> = { high: "High", mid: "Mid", low: "Low" };

export function localizedFieldTip(field: FortuneField, score: number, say: Say) {
  return say(`fortuneTip${areaWord[field]}${bandWord[bandOf(score)]}`);
}

/** 분야 칸 첫 문장. 덕질의 높음·낮음은 이전부터 있던 fieldFandomHigh·fieldFandomLow 를 그대로 쓴다. */
export function localizedFieldNote(field: FortuneField, score: number, say: Say) {
  const level = bandOf(score);
  if (field === "fandom" && level !== "mid") return say(level === "high" ? "fieldFandomHigh" : "fieldFandomLow");
  return say(`fortuneNote${areaWord[field]}${bandWord[level]}`);
}

export const localizedRankLine = (rank: "highest" | "lowest", say: Say) => say(rank === "highest" ? "fortuneRankHigh" : "fortuneRankLow");

const localizedRange = (hour: NonNullable<Hour>, say: Say) => say("hourRange", { start: hour.start, end: hour.end });

export function localizedPeriodHours(period: Period, luck: { luckyHour: Hour; restHour: Hour }, say: Say) {
  const lines: string[] = [];
  if (inPeriod(period, luck.luckyHour)) lines.push(say("fortuneHoursLucky", { range: localizedRange(luck.luckyHour!, say) }));
  if (inPeriod(period, luck.restHour)) lines.push(say("fortuneHoursRest", { range: localizedRange(luck.restHour!, say) }));
  return lines.join(" ");
}

export function localizedOverview(fields: Fields, luck: { luckyHour: Hour; restHour: Hour }, say: Say) {
  const extreme = extremeFields(fields);
  const lines: string[] = [];
  if (extreme) {
    lines.push(say("fortuneBest", { field: say(`fortuneArea${areaWord[extreme.highest]}`) }));
    lines.push(say("fortuneWorst", { field: say(`fortuneArea${areaWord[extreme.lowest]}`) }));
  }
  if (luck.luckyHour) lines.push(say("fortuneLuckyHours", { range: localizedRange(luck.luckyHour, say) }));
  return lines.join(" ");
}

/** 행운의 코디 한 줄. 색·소품·방향은 호출하는 쪽에서 그 언어 낱말로 바꿔 넘긴다. */
export const localizedCoordi = (color: string, item: string, direction: string, say: Say) => say("fortuneCoordi", { color, item, direction });
