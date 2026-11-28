"use client";
import type { CSSProperties, ReactNode } from "react";
import { Gift } from "@/components/fan-ui/fan-icons";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { attendanceFirstStampLabel, attendanceRecoverLabel, attendanceTomorrowLabel } from "@/features/group-wallet/ui/attendance-copy";
import type { AppLocale } from "@/i18n/locales";
import type { AttendanceTitleKind, AttendanceTomorrow, AttendanceWeekCell } from "../domain/attendance-week";
import { dukjilText } from "./dukjil-copy";
import { EarnBadge } from "./earn-badge";
import { StampPress } from "./stamp-press";
import styles from "./dukjil.module.css";
import missionStyles from "./fan-missions.module.css";

const STAMP_ART = "/images/stamps/ink-v1/daily-checkin.webp";

/** 제목 세 갈래의 글: 처음 · 이어가는 중(연속 n일) · 놓친 뒤 다시 시작. */
export function attendanceHeading(locale: AppLocale, kind: AttendanceTitleKind, streak: number) {
  return kind === "first" ? attendanceFirstStampLabel(locale) : kind === "recover" ? attendanceRecoverLabel(locale) : dukjilText(locale, "dukjilStreak", [streak]);
}

/** 7칸 한 줄: 찍은 칸(도장) · 오늘 · 내일(점선) · 남은 칸. 보너스 날은 선물 그림. 팬페이지 출석 창·지갑 출석이 같은 칸을 쓴다. */
export function AttendanceWeekTrack({ locale, cells }: { locale: AppLocale; cells: readonly AttendanceWeekCell[] }) {
  return (
    <ol className={styles.track}>
      {cells.map(cell => (
        <li key={cell.day} data-row="" className={styles.trackDay} data-state={cell.state} aria-current={cell.state === "today" ? "date" : undefined}>
          {cell.state === "done" ? <><img src={STAMP_ART} alt="" width={40} height={40} /><span className={styles.srOnly}>{dukjilText(locale, "dukjilDayDone", [cell.day])}</span></>
            : cell.bonus ? <><FanIcon icon={Gift} size={20} /><span className={styles.srOnly}>{cell.day.toLocaleString(locale)}</span></> : cell.day.toLocaleString(locale)}
        </li>
      ))}
    </ol>
  );
}

/** 내일 칸의 받을 양. 값은 호출하는 쪽이 서버 규칙(카탈로그·지갑 규칙)에서 준다. 없으면 줄을 그리지 않는다. */
export function AttendanceTomorrowRow({ locale, tomorrow }: { locale: AppLocale; tomorrow: AttendanceTomorrow | null }) {
  if (!tomorrow || tomorrow.points === undefined) return null;
  return (
    <dl className={`${styles.checkinRewards} ${styles.checkinTomorrow}`} data-attendance-tomorrow={tomorrow.day}>
      <div>
        <dt>{attendanceTomorrowLabel(locale)}</dt>
        <dd className={styles.checkinTomorrowValue}>
          {tomorrow.bonus ? <FanIcon icon={Gift} size={16} /> : null}
          <EarnBadge variant="inline" locale={locale} points={tomorrow.points} slot />
        </dd>
      </div>
    </dl>
  );
}

/** 출석 카드: 도장 그림 + 제목 + 진행 막대, 7칸, 내일 줄. 그 아래에 올 내용(보상 표 등)은 children으로 같은 틀 안에 둔다. */
export function AttendanceWeekCard({ locale, heading, stamped, filled, cells, tomorrow, children }: { locale: AppLocale; heading: string; stamped: boolean; filled: number; cells: readonly AttendanceWeekCell[]; tomorrow: AttendanceTomorrow | null; children?: ReactNode }) {
  return (
    <div className={styles.checkinBox}>
      <div className={styles.checkinHead}>
        {stamped ? <StampPress state="stamped" size={48} /> : <img className={styles.checkinArt} src={STAMP_ART} alt="" width={48} height={48} />}
        <div className={styles.checkinHeadCopy}>
          <FanHeading as="h3">{heading}</FanHeading>
          <span className={styles.checkinBar}>
            <span className={missionStyles.bar} role="progressbar" aria-label={heading} aria-valuemin={0} aria-valuemax={7} aria-valuenow={filled}><i style={{ "--mission-fill": filled / 7 } as CSSProperties} /></span>
            <span className={missionStyles.count}>{filled.toLocaleString(locale)}/{(7).toLocaleString(locale)}</span>
          </span>
        </div>
      </div>
      <AttendanceWeekTrack locale={locale} cells={cells} />
      <AttendanceTomorrowRow locale={locale} tomorrow={tomorrow} />
      {children}
    </div>
  );
}
