"use client";

import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { personalityAxes, type QuizStrength } from "@/features/chemi/domain/personality-quiz";
import type { PersonalityCopy } from "@/features/chemi/personality/copy";
import { letterKeys } from "./type-letters";
import { LetterTiles } from "./type-tiles";
import styles from "./type-screen.module.css";

/** 테스트 결과: 4글자와 글자별 세기. 세기가 '살짝'인 글자 옆에서 바꿔 볼 수 있다. */
export function TypeResult({ copy, type, strengths, onChange, onMatch, onRetake }: Readonly<{
  copy: PersonalityCopy; type: string; strengths: QuizStrength[] | null;
  onChange: (type: string) => void; onMatch: () => void; onRetake: () => void;
}>) {
  const { ui } = copy;
  const strengthLabel = { clear: ui.strClear, normal: ui.strNormal, slight: ui.strSlight } as const;
  const flip = (axis: number) => {
    const pair = personalityAxes[axis];
    onChange([...type].map((letter, i) => (i === axis ? (letter === pair[0] ? pair[1] : pair[0]) : letter)).join(""));
  };
  return (
    <FanSurface appearance="plain" className={styles.result}>
      <FanText role="label">{ui.yourType}</FanText>
      <LetterTiles letters={type} size="lg" captions={strengths ? strengths.map((value) => strengthLabel[value]) : undefined}
        names={[...type].map((letter) => ui[letterKeys[letter as keyof typeof letterKeys]])}
        onFlip={strengths ? strengths.map((value, axis) => (value === "slight" ? () => flip(axis) : null)) : undefined} flipLabel={ui.change} />
      <div className={styles.actions}>
        <FanAction variant="primary" size="lg" onClick={onMatch}>{ui.toMatch}</FanAction>
        <FanAction variant="text" onClick={onRetake}>{ui.retake}</FanAction>
      </div>
    </FanSurface>
  );
}
