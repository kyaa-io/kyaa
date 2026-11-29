"use client";

import Link from "@/components/fan-ui/hover-prefetch-link";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { ChevronRight } from "@/components/fan-ui/fan-icons";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { COURSE_SECTIONS } from "@/features/chemi/games/content-course";
import { fillCourse, getCourseCopy } from "./course-copy";
import { COURSE_HERO, COURSE_PATH } from "./course-data";
import styles from "./course.module.css";

/** 최애 런 입구의 콘텐츠 맵 목록. 지금은 안동 편 한 줄. */
export function CourseEntry({ locale }: { locale: string }) {
  const copy = getCourseCopy(locale);
  return <section className={styles.entry} aria-label={copy.kind}>
    <FanHeading as="h2">{copy.kind}</FanHeading>
    <FanSurface as="div" appearance="list">
      <Link className={styles.entryRow} href={`${COURSE_PATH}?locale=${locale}`}>
        <img src={COURSE_HERO} alt="" width={96} height={54} loading="lazy" />
        <span className={styles.entryText}>
          <FanText role="item">{copy.title}</FanText>
          <FanText role="meta">{fillCourse(copy.sections, { n: COURSE_SECTIONS })}</FanText>
        </span>
        <FanIcon icon={ChevronRight} />
      </Link>
    </FanSurface>
  </section>;
}
