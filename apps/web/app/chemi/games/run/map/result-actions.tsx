"use client";

import { FanAction } from "@/components/fan-ui/fan-action";
import runStyles from "../run.module.css";

export function CourseResultActions({ busy, onAgain, label, title, locale }: { busy: boolean; onAgain: () => void; label: string; title: string; locale: string }) {
  return <div className={runStyles.next}>
    <div className={runStyles.nextRow}>
      <FanAction variant="primary" disabled={busy} onClick={onAgain}>{label}</FanAction>
      <FanAction variant="text" href={`/chemi/games/run?locale=${locale}`}>{title}</FanAction>
    </div>
  </div>;
}
