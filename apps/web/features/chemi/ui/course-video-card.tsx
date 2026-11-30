"use client";

import { useEffect, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { getCourseCopy, fillCourse } from "@/app/chemi/games/run/map/course-copy";
import { COURSE_HERO, COURSE_ID, COURSE_PATH } from "@/app/chemi/games/run/map/course-data";
import { ANDONG_COURSE, COURSE_SECTIONS } from "@/features/chemi/games/content-course";
import type { AppLocale } from "@/i18n/locales";
import styles from "./course-video-card.module.css";

/**
 * Under a post's embedded video: the content map that was cut from that video. The card shows only when the
 * 케미 tab answers for the map, so a deployment with the tab closed never links to a missing page.
 */
export function CourseVideoCard({ videoId, locale }: { videoId: string; locale: AppLocale }) {
  const [open, setOpen] = useState(false);
  const matches = videoId === ANDONG_COURSE.videoId;
  useEffect(() => {
    if (!matches) return;
    const controller = new AbortController();
    fetch("/api/chemi/course", {
      method: "POST", signal: controller.signal, headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "open", course: COURSE_ID }),
    }).then((response) => setOpen(response.ok)).catch(() => {});
    return () => controller.abort();
  }, [matches]);
  if (!matches || !open) return null;
  const copy = getCourseCopy(locale);
  return <FanSurface className={styles.card}>
    <div className={styles.row}>
      <img src={COURSE_HERO} alt="" width={96} height={54} loading="lazy" />
      <div className={styles.text}>
        <FanText role="item">{fillCourse(copy.fanTitle, { title: copy.title })}</FanText>
        <FanText role="meta">{fillCourse(copy.sections, { n: COURSE_SECTIONS })}</FanText>
      </div>
    </div>
    <FanAction variant="primary" fullWidth href={`${COURSE_PATH}?locale=${locale}`}>{copy.runThis}</FanAction>
  </FanSurface>;
}
