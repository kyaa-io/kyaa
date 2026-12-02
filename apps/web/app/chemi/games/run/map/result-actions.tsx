"use client";

import type { ReactNode } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanText } from "@/components/fan-ui/fan-text";
import runStyles from "../run.module.css";

export function CourseResultActions({ busy, onAgain, label, title, locale, spentLine }: { busy: boolean; onAgain: () => void; label: ReactNode; title: string; locale: string; spentLine?: string }) {
  return <div className={runStyles.next}>
    <div className={runStyles.nextRow}>
      {spentLine ? <FanText as="p" role="item">{spentLine}</FanText> : <FanAction variant="primary" disabled={busy} onClick={onAgain}>{label}</FanAction>}
      <FanAction variant="text" href={`/chemi/games/run?locale=${locale}`}>{title}</FanAction>
    </div>
  </div>;
}
