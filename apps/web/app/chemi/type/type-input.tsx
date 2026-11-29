"use client";

import { useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanTabs } from "@/components/fan-ui/fan-tabs";
import { FanText } from "@/components/fan-ui/fan-text";
import { parsePersonalityType, personalityAxes } from "@/features/chemi/domain/personality-quiz";
import type { PersonalityCopy } from "@/features/chemi/personality/copy";
import { letterKeys } from "./type-letters";
import styles from "./type-screen.module.css";

/** 직접 입력: 4칸 고르기. 'intp'·'INTP-A'를 붙여 넣으면 앞 네 글자를 칸에 채운다. */
export function TypeInput({ copy, initial, onDone }: Readonly<{ copy: PersonalityCopy; initial: string | null; onDone: (type: string) => void }>) {
  const { ui } = copy;
  const [letters, setLetters] = useState<(string | null)[]>(initial ? [...initial] : [null, null, null, null]);
  const [text, setText] = useState(initial ?? "");
  const [invalid, setInvalid] = useState(false);
  const pick = (axis: number, letter: string) => {
    const next = letters.map((value, i) => (i === axis ? letter : value));
    setLetters(next);
    setText(next.every(Boolean) ? next.join("") : "");
    setInvalid(false);
  };
  const typed = (value: string) => {
    setText(value);
    const parsed = parsePersonalityType(value);
    setInvalid(!parsed && value.trim().length >= 4);
    if (parsed) setLetters([...parsed]);
  };
  const complete = letters.every(Boolean) ? letters.join("") : null;
  return (
    <FanSurface appearance="plain" className={styles.form}>
      <label className={styles.field}>
        <FanText role="label">{ui.inputLabel}</FanText>
        <input className={styles.input} value={text} onChange={(event) => typed(event.target.value)} placeholder={ui.inputPlaceholder}
          autoCapitalize="characters" autoComplete="off" spellCheck={false} aria-invalid={invalid} />
        {invalid && <FanText role="meta" className={styles.invalid}>{ui.inputInvalid}</FanText>}
      </label>
      <div className={styles.axes}>
        {personalityAxes.map((pair, axis) => (
          <FanTabs key={pair} variant="chip" label={`${pair[0]} / ${pair[1]}`} current={letters[axis] ?? ""}
            items={[...pair].map((letter) => ({ key: letter, label: `${letter} ${ui[letterKeys[letter as keyof typeof letterKeys]]}`, onSelect: () => pick(axis, letter) }))} />
        ))}
      </div>
      <FanAction variant="primary" size="lg" disabled={!complete} onClick={() => complete && onDone(complete)}>{ui.inputConfirm}</FanAction>
    </FanSurface>
  );
}
