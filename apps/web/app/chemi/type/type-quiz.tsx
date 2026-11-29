"use client";

import { useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import { personalityQuizProgress, personalityQuizStrengths, personalityQuizTotal, type QuizAnswer, type QuizStrength } from "@/features/chemi/domain/personality-quiz";
import type { PersonalityCopy } from "@/features/chemi/personality/copy";
import styles from "./type-screen.module.css";

/** 간단 테스트: 한 번에 한 문항. A 문장과 B 문장 사이의 네 칸 척도 하나로 답한다. 기본 8문항, 애매한 글자만 1문항씩 더(최대 12). A = E·S·T·J 쪽, B = I·N·F·P 쪽. */
export function TypeQuiz({ copy, onDone }: Readonly<{ copy: PersonalityCopy; onDone: (type: string, strengths: QuizStrength[]) => void }>) {
  const { ui, quiz } = copy;
  const [answers, setAnswers] = useState<QuizAnswer[]>([]);
  const state = personalityQuizProgress(answers);
  const question = state.question === null ? null : quiz[state.question];
  const answer = (value: QuizAnswer) => {
    const next = [...answers, value];
    const after = personalityQuizProgress(next);
    if (after.type) onDone(after.type, personalityQuizStrengths(next));
    else setAnswers(next);
  };
  if (!question) return null;
  const scale = [
    { value: -2, label: ui.ansA2 }, { value: -1, label: ui.ansA1 }, { value: 1, label: ui.ansB1 }, { value: 2, label: ui.ansB2 },
  ] as const;
  return (
    <div className={styles.quiz}>
      <FanText role="label" className={styles.step}>{answers.length + 1} / {personalityQuizTotal(answers)}</FanText>
      <FanHeading as="h2">{question.stem}</FanHeading>
      <div className={styles.item} role="group" aria-label={question.stem}>
        <FanText as="p" role="body"><strong>A</strong> {question.a}</FanText>
        <div className={styles.scale}>
          {scale.map(({ value, label }) => (
            <FanAction key={value} variant="text" className={styles.scaleStep} leadingIcon={<span className={styles.dot} data-strength={Math.abs(value)} aria-hidden="true" />} onClick={() => answer(value)}>
              {label}
            </FanAction>
          ))}
        </div>
        <FanText as="p" role="body"><strong>B</strong> {question.b}</FanText>
      </div>
      {answers.length > 0 && <FanAction variant="text" onClick={() => setAnswers(answers.slice(0, -1))}>← {ui.prev}</FanAction>}
    </div>
  );
}
