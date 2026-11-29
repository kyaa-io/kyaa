"use client";

import { useEffect, useState } from "react";
import { FanSectionHeader } from "@/components/fan-ui/fan-heading";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import Link from "@/components/fan-ui/hover-prefetch-link";
import { getCourseCopy, fillCourse } from "@/app/chemi/games/run/map/course-copy";
import { COURSE_ID, COURSE_PATH, COURSE_STAMP, COURSE_STAMP_GOLD } from "@/app/chemi/games/run/map/course-data";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import type { AppLocale } from "@/i18n/locales";
import styles from "./my-course-stamps.module.css";

type Stamp = { course: string; stars: number; gold: boolean; clearedAt: string };

/** MY: stamps earned by finishing a content map. Nothing is drawn until the first one is earned or while the 케미 tab is closed. */
export function MyCourseStamps({ locale }: { locale: AppLocale }) {
  const auth = useByUsAuth();
  const [stamps, setStamps] = useState<Stamp[]>([]);
  useEffect(() => {
    if (!auth.authenticated) return;
    let active = true;
    void (async () => {
      const token = await auth.getAccessToken();
      const response = await fetch("/api/chemi/course", {
        method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: "stamps" }),
      });
      const body = response.ok ? await response.json() as { stamps?: Stamp[] } : null;
      if (active && Array.isArray(body?.stamps)) setStamps(body.stamps);
    })().catch(() => {});
    return () => { active = false; };
  }, [auth.authenticated, auth.getAccessToken]);
  if (stamps.length === 0) return null;
  const copy = getCourseCopy(locale);
  return <section aria-labelledby="my-course-stamps">
    <FanSectionHeader id="my-course-stamps" variant="personal" title={copy.stampKind} />
    <FanSurface appearance="list">
      {stamps.filter((stamp) => stamp.course === COURSE_ID).map((stamp) => <Link key={stamp.course} data-row="" className={styles.row} href={`${COURSE_PATH}?locale=${locale}`}>
        <img src={stamp.gold ? COURSE_STAMP_GOLD : COURSE_STAMP} alt="" width={64} height={64} loading="lazy" />
        <span className={styles.text}>
          <FanText role="item">{fillCourse(copy.stampName, { title: copy.title })}</FanText>
          <FanText role="meta">{stamp.gold ? copy.gold : new Date(stamp.clearedAt).toLocaleDateString(locale)}</FanText>
        </span>
      </Link>)}
    </FanSurface>
  </section>;
}
