export const personalityAxes = ['EI', 'SN', 'TF', 'JP'] as const;
export type QuizAnswer = -2 | -1 | 1 | 2;

export function parsePersonalityType(input: string): string | null {
  return /^([EI][SN][TF][JP])(?:-[AT])?$/.exec(input.trim().toUpperCase())?.[1] ?? null;
}

// The first eight questions cycle through the four axes twice. Answers on
// opposite sides trigger one follow-up. Strength never overrides a majority.
export function personalityQuizProgress(answers: readonly QuizAnswer[]) {
  const votes = [0, 0, 0, 0];
  const totals = [0, 0, 0, 0];
  const followups: number[] = [];
  for (const [index, answer] of answers.entries()) {
    const axis = index < 8 ? index % 4 : followups[index - 8];
    if (axis === undefined || ![-2, -1, 1, 2].includes(answer)) {
      throw new RangeError('Invalid personality quiz answers');
    }
    votes[axis] += Math.sign(answer);
    totals[axis] += answer;
    if (index >= 4 && index < 8 && Math.abs(totals[axis]) <= 1) {
      followups.push(axis);
    }
  }
  const next = answers.length < 8 ? answers.length : followups[answers.length - 8];
  if (next !== undefined) {
    return { question: answers.length < 8 ? next : 8 + next, type: null };
  }
  return {
    question: null,
    type: personalityAxes.map((letters, axis) => letters[votes[axis] < 0 ? 0 : 1]).join(''),
  };
}

/** 진행 표시의 분모: 기본 8문항 + 지금까지 애매하다고 드러난 글자 수(최대 12). */
export function personalityQuizTotal(answers: readonly QuizAnswer[]): number {
  const totals = [0, 0, 0, 0];
  let followups = 0;
  for (const [index, answer] of answers.slice(0, 8).entries()) {
    totals[index % 4] += answer;
    if (index >= 4 && Math.abs(totals[index % 4]) <= 1) followups += 1;
  }
  return 8 + followups;
}

export type QuizStrength = "clear" | "normal" | "slight";

// 글자마다 그 글자를 물은 답의 합으로 세기를 나눈다. 세기는 막대 표시에만 쓰고 글자는 바꾸지 않는다.
export function personalityQuizStrengths(answers: readonly QuizAnswer[]): QuizStrength[] {
  const totals = [0, 0, 0, 0];
  const followups: number[] = [];
  for (const [index, answer] of answers.entries()) {
    const axis = index < 8 ? index % 4 : followups[index - 8];
    totals[axis] += answer;
    if (index >= 4 && index < 8 && Math.abs(totals[axis]) <= 1) followups.push(axis);
  }
  return totals.map((total) => (Math.abs(total) >= 3 ? "clear" : Math.abs(total) === 2 ? "normal" : "slight"));
}
