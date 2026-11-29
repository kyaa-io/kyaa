"use client";

import { calculateFourPillars, type BirthInfo } from "manseryeok";
import { useMemo } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { useOwnedFanResource } from "@/components/fan-ui/use-owned-fan-resource";
import { fanLoginHref } from "@/components/login-href";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { chemiProfileResponseSchema, type ChemiProfileResponse } from "@/features/chemi/domain/contracts/profile";
import { sajuPersonality, sameLetterCount, type SajuChartLike } from "@/features/chemi/domain/personality-saju";
import type { PersonalityCopy } from "@/features/chemi/personality/copy";
import type { AppLocale } from "@/i18n/locales";
import { LetterTiles } from "./type-tiles";
import styles from "./type-screen.module.css";

const parseProfile = (value: unknown) => chemiProfileResponseSchema.parse(value);

type Birth = NonNullable<ChemiProfileResponse["birth"]>;

/** 저장한 생일로 사주 네 기둥을 만든다. 시간을 모르면 시주 없이 센다. 같은 생일은 늘 같은 결과다. */
function chartOf(birth: Birth): SajuChartLike {
  const [year, month, day] = birth.birthDate.split("-").map(Number);
  const known = birth.timePrecision !== "unknown" && birth.birthTime !== null;
  const [hour, minute] = known ? birth.birthTime!.split(":").map(Number) : [12, 0];
  const chart = calculateFourPillars({
    year, month, day, hour, minute, isLunar: birth.calendar !== "solar", isLeapMonth: birth.calendar === "lunar_leap",
    dayBoundary: "jasi", trueSolarTime: { longitude: 126.978, applyEquationOfTime: false, applyHistoricalDst: true },
  } as BirthInfo);
  return { pillars: { year: chart.year, month: chart.month, day: chart.day, hour: known ? chart.hour : null }, timeKnown: known } as SajuChartLike;
}

export function TypeBonus({ copy, locale, type, back }: Readonly<{ copy: PersonalityCopy; locale: AppLocale; type: string; back: string }>) {
  const { ui } = copy;
  const auth = useByUsAuth();
  const { state } = useOwnedFanResource("/api/chemi/profile", parseProfile, auth);
  const birth = state.status === "ready" ? state.data.birth : null;
  const saju = useMemo(() => (birth ? sajuPersonality(chartOf(birth)) : null), [birth]);
  const here = `/chemi/type?locale=${locale}&step=bonus&type=${type}`;

  const needsLogin = auth.ready && !auth.authenticated;
  const needsBirth = !needsLogin && state.status === "ready" && !birth;
  let body;
  if (needsLogin || needsBirth) {
    body = (
      <>
        <FanAction variant="primary" size="lg" href={needsLogin ? fanLoginHref(locale, here) : `/my/birth?locale=${locale}`}>{needsLogin ? ui.bonusLogin : ui.bonusBirth}</FanAction>
      </>
    );
  } else if (state.status === "error") {
    body = <FanText role="body">{ui.bonusError}</FanText>;
  } else if (!saju) {
    body = <FanText role="body">{ui.bonusLoading}</FanText>;
  } else {
    const marks = [...type].map((letter, index) => letter === saju.type[index]);
    const tiltLabel = { even: ui.tiltEven, some: ui.tiltSome, clear: ui.tiltClear } as const;
    body = (
      <>
        <div className={styles.versusRows}>
          <FanText role="label">{ui.rowSaju}</FanText>
          <LetterTiles letters={saju.type} size="lg" marks={marks} captions={saju.tilts.map((tilt) => tiltLabel[tilt])} />
          <FanText role="label">{ui.rowMine}</FanText>
          <LetterTiles letters={type} size="lg" marks={marks} />
        </div>
        <FanHeading as="h2">{ui.same.replace("{n}", String(sameLetterCount(type, saju.type)))}</FanHeading>
        <div className={styles.near}>
          <FanText role="label">{ui.near}</FanText>
          {saju.near.map((value) => <LetterTiles key={value} letters={value} size="sm" />)}
        </div>
        {!saju.timeKnown && <FanText role="meta">{ui.timeUnknown}</FanText>}
      </>
    );
  }
  return (
    <FanSurface appearance="plain" className={styles.bonus}>
      <FanHeading as="h2">{ui.bonusTitle}</FanHeading>
      {body}
      <FanAction variant="text" href={back}>← {ui.toMatch}</FanAction>
    </FanSurface>
  );
}
