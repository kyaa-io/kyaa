"use client";

/**
 * 오전·오후·밤 칸의 '지금 시간대 한마디'(CHEMI-DAYPART-1128). 오늘의 운세·별자리·몰아보기가 함께 쓴다.
 * 점수와 한 줄 풀이는 처음부터 보이고, 이 한마디만 기기 현지 시각이 그 시간대 시작(05·11·17시)을 지나면 열린다.
 * 하루의 기준은 한국 날짜(K-d17a5e)다: 지난 날의 풀이는 모두 열려 있고, 오늘 풀이만 현지 시각으로 판단한다.
 */
import { useEffect, useMemo, useState } from "react";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { LockKeyhole } from "@/components/fan-ui/fan-icons";
import { FanText } from "@/components/fan-ui/fan-text";
import styles from "./daypart-note.module.css";

export const DAYPARTS = ["morning", "afternoon", "night"] as const;
export type Daypart = (typeof DAYPARTS)[number];
export const DAYPART_START_HOUR: Record<Daypart, number> = { morning: 5, afternoon: 11, night: 17 };

export type OpenDayparts = Record<Daypart, boolean>;

export const daypartOpensAt = (period: Daypart) => `${String(DAYPART_START_HOUR[period]).padStart(2, "0")}:00`;

export function koreanDay(now: Date) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
}

/** `resultDay`: 풀이의 한국 날짜. 오늘보다 앞이면 모두 열림, 뒤면 모두 닫힘, 오늘이면 기기 현지 시각으로 판단한다. */
export function openDayparts(now: Date, resultDay: string): OpenDayparts {
  const today = koreanDay(now);
  const hour = now.getHours();
  return {
    morning: resultDay < today || (resultDay === today && hour >= DAYPART_START_HOUR.morning),
    afternoon: resultDay < today || (resultDay === today && hour >= DAYPART_START_HOUR.afternoon),
    night: resultDay < today || (resultDay === today && hour >= DAYPART_START_HOUR.night),
  };
}

const sameOpen = (a: OpenDayparts, b: OpenDayparts) => DAYPARTS.every((period) => a[period] === b[period]);

/** 화면을 열어 둔 채 시간이 지나도(그리고 탭으로 돌아왔을 때) 칸이 열리도록 다시 판단한다. */
export function useOpenDayparts(resultDay: string): OpenDayparts {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const refresh = () =>
      setNow((current) => {
        const next = new Date();
        return sameOpen(openDayparts(current, resultDay), openDayparts(next, resultDay)) ? current : next;
      });
    refresh();
    const timer = window.setInterval(refresh, 30_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [resultDay]);
  return useMemo(() => openDayparts(now, resultDay), [now, resultDay]);
}

export function DaypartNote({ period, open, text }: { period: Daypart; open: boolean; text: string }) {
  if (open)
    return (
      <FanText as="p" role="body" className={styles.note} data-daypart-note="open">
        {text}
      </FanText>
    );
  return (
    <FanText as="p" role="meta" className={styles.locked} data-daypart-note="locked">
      <FanIcon icon={LockKeyhole} size={16} />
      <span>{daypartOpensAt(period)}</span>
    </FanText>
  );
}
