"use client";

import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import { fillCourse, type CourseCopy } from "./course-copy";
import styles from "./course.module.css";

/** Guest run halted at the end of section 2: sign in to continue from the same spot, or start over. */
export function StopPanel({ copy, onLogin, onAgain }: { copy: CourseCopy; onLogin: () => void; onAgain: () => void }) {
  return <div className={styles.stop}>
    <FanText role="label" className={styles.kicker}>{fillCourse(copy.stopLabel, { n: 2 })}</FanText>
    <FanHeading as="h2">{copy.stopTitle}</FanHeading>
    <FanAction variant="primary" fullWidth onClick={onLogin}>{copy.stopLogin}</FanAction>
    <FanAction variant="text" onClick={onAgain}>{copy.stopAgain}</FanAction>
  </div>;
}
