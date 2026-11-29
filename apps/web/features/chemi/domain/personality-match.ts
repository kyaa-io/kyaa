import { parsePersonalityType } from "./personality-quiz";

export const personalityCreators = ["changha", "yuna", "elina"] as const;
export type PersonalityCreator = (typeof personalityCreators)[number];

/** 최애 4글자. 창하·유나는 본인 발언 원본, 엘리나는 사용자 확인(2026-11-28). */
export const creatorTypes: Record<PersonalityCreator, string> = {
  changha: "INTP",
  yuna: "INFJ",
  elina: "ENFP",
};

const stacks: Record<string, readonly [string, string]> = {
  INTP: ["Ti", "Ne"], ISTP: ["Ti", "Se"], ENTP: ["Ne", "Ti"], ESTP: ["Se", "Ti"],
  INFJ: ["Ni", "Fe"], ISFJ: ["Si", "Fe"], ENFJ: ["Fe", "Ni"], ESFJ: ["Fe", "Si"],
  INTJ: ["Ni", "Te"], ISTJ: ["Si", "Te"], ENTJ: ["Te", "Ni"], ESTJ: ["Te", "Si"],
  INFP: ["Fi", "Ne"], ISFP: ["Fi", "Se"], ENFP: ["Ne", "Fi"], ESFP: ["Se", "Fi"],
};

export const personalityTypes = Object.keys(stacks);

export const matchShapes = ["A", "B", "C", "D", "E", "F", "G", "H"] as const;
export type MatchShape = (typeof matchShapes)[number];

type Relation = "same" | "mirror" | "cousin" | "opposite";

// 같은 종류의 기능끼리 방향(안·밖)이 같은지, 종류(T/F·S/N)가 같은지로 네 관계를 나눈다.
function relation(mine: string, other: string): Relation {
  const sameKind = mine[0] === other[0];
  const sameDirection = mine[1] === other[1];
  if (sameKind && sameDirection) return "same";
  if (sameKind) return "mirror";
  return sameDirection ? "cousin" : "opposite";
}

const judging = (type: string) => stacks[type].find((fn) => /^[TF]/.test(fn))!;
const perceiving = (type: string) => stacks[type].find((fn) => /^[SN]/.test(fn))!;

// 판단 기능 관계 + 인식 기능 관계 → 8가지 만남 모양. 16유형이 만들 수 있는 조합은 이 8개뿐이다.
const shapeByRelations: Record<string, MatchShape> = {
  "same/same": "A", "same/cousin": "B", "mirror/mirror": "C", "mirror/opposite": "D",
  "cousin/same": "E", "cousin/cousin": "F", "opposite/opposite": "G", "opposite/mirror": "H",
};

export function matchShape(fan: string, creator: string): MatchShape {
  const key = `${relation(judging(fan), judging(creator))}/${relation(perceiving(fan), perceiving(creator))}`;
  const shape = shapeByRelations[key];
  if (!shape) throw new RangeError(`Unreachable function pairing: ${fan} × ${creator}`);
  return shape;
}

/**
 * 궁합표 네 단계(클수록 서로 채우는 정도가 큼). 8가지 만남 모양을 결과 문장의 뜻에 맞춰 두 개씩 묶었다.
 * 4 서로 채워요(G 빈칸 채우기·H 반대편 맡기) · 3 말이 잘 통해요(A 같은 도구·B 같은 잣대) ·
 * 2 서로 배워요(C 같은 언어 반대 방향·D 같은 언어 다른 시계) · 1 맞춰 가요(E 같은 눈 다른 기준·F 처음 보는 세계).
 * 16×16 어느 줄·열이든 각 단계가 네 칸씩, 표는 두 유형의 자리를 바꿔도 같다.
 */
export type MatchLevel = 1 | 2 | 3 | 4;
const levelByShape: Record<MatchShape, MatchLevel> = { A: 3, B: 3, C: 2, D: 2, E: 1, F: 1, G: 4, H: 4 };
export const matchLevels: readonly MatchLevel[] = [4, 3, 2, 1];
export const matchLevel = (a: string, b: string): MatchLevel => levelByShape[matchShape(a, b)];

/** 표의 줄·열 순서: 감정 직관 · 사고 직관 · 장인 · 관리자 묶음. */
export const chartOrder = [
  "INFP", "ENFP", "INFJ", "ENFJ", "INTJ", "ENTJ", "INTP", "ENTP",
  "ISFP", "ESFP", "ISTP", "ESTP", "ISFJ", "ESFJ", "ISTJ", "ESTJ",
] as const;

export type MatchPair = { fan: string; creator: PersonalityCreator; shape: MatchShape; fanFirst: "E" | "I"; creatorFirst: "E" | "I" };

/** 내 4글자와 최애의 만남. 입력은 parsePersonalityType 과 같은 규칙으로 받는다. */
export function matchPair(fanInput: string, creator: PersonalityCreator): MatchPair | null {
  const fan = parsePersonalityType(fanInput);
  if (!fan) return null;
  const creatorType = creatorTypes[creator];
  return {
    fan, creator, shape: matchShape(fan, creatorType),
    fanFirst: fan[0] as "E" | "I", creatorFirst: creatorType[0] as "E" | "I",
  };
}
