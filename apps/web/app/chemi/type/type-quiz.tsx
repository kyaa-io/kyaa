"use client";

import { useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { personalityQuizProgress, personalityQuizStrengths, type QuizAnswer, type QuizStrength } from "@/features/chemi/domain/personality-quiz";
import type { PersonalityCopy } from "@/features/chemi/personality/copy";
import styles from "./type-screen.module.css";

/** 간단 테스트: 기본 8문항, 애매한 글자만 1문항씩 더(최대 12). A = E·S·T·J 쪽, B = I·N·F·P 쪽. */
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
  return (
    <div className={styles.quiz}>
      <FanText role="label" className={styles.step}>{answers.length + 1}</FanText>
      <FanHeading as="h2">{question.stem}</FanHeading>
      <div className={styles.options}>
        <FanSurface appearance="plain" className={styles.option}>
          <FanText role="body">{question.a}</FanText>
          <div className={styles.answers}>
            <FanAction variant="neutral" size="sm" onClick={() => answer(-2)}>{ui.ansA2}</FanAction>
            <FanAction variant="neutral" size="sm" onClick={() => answer(-1)}>{ui.ansA1}</FanAction>
          </div>
        </FanSurface>
        <FanSurface appearance="plain" className={styles.option}>
          <FanText role="body">{question.b}</FanText>
          <div className={styles.answers}>
            <FanAction variant="neutral" size="sm" onClick={() => answer(1)}>{ui.ansB1}</FanAction>
            <FanAction variant="neutral" size="sm" onClick={() => answer(2)}>{ui.ansB2}</FanAction>
          </div>
        </FanSurface>
      </div>
      {answers.length > 0 && <FanAction variant="text" onClick={() => setAnswers(answers.slice(0, -1))}>← {ui.prev}</FanAction>}
    </div>
  );
}
