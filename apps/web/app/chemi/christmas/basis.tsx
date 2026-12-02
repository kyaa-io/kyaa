"use client";

import type { CSSProperties } from "react";
import { FanDisclosure } from "@/components/fan-ui/fan-collapsible";
import { FanHanja } from "@/components/fan-ui/fan-hanja";
import { FanText } from "@/components/fan-ui/fan-text";
import type { AppLocale } from "@/i18n/locales";
import { fillCopy } from "@/features/chemi/ui/frame/birth-copy";
import styles from "./basis.module.css";

/** 화면에만 쓰는 한자 표. 값은 사주 계산표(saju/chart.ts)와 같고, 같은지는 basis.test.tsx 가 확인한다. */
// hangul-ok: 사주 계산표의 천간 글자와 같은 값으로, 엔진이 준 글자를 찾는 데만 쓴다
export const stemLetters = "갑을병정무기경신임계";
export const stemHanja = "甲乙丙丁戊己庚辛壬癸";
// hangul-ok: 사주 계산표의 지지 글자와 같은 값으로, 엔진이 준 글자를 찾는 데만 쓴다
export const branchLetters = "자축인묘진사오미신유술해";
export const branchHanja = "子丑寅卯辰巳午未申酉戌亥";

type Pillar = { heavenlyStem: string; earthlyBranch: string };
export type BasisPillars = Record<"hour" | "day" | "month" | "year", Pillar | null>;
const order = ["hour", "day", "month", "year"] as const;

type BasisCopy = {
  basis: string; basisDay: string; basisDayPlain: string; basisPillars: readonly string[]; basisMe: string;
  relations: Record<string, string>;
};

/** 한 글자: 한국어는 한글을 크게·한자를 작게, 다른 언어는 한자만(한글을 읽을 수 없다). */
function Letter({ letter, hanja, korean }: { letter: string; hanja: string; korean: boolean }) {
  return korean
    ? <span className={styles.letter}><FanText role="item">{letter}</FanText><FanText role="meta" className={styles.small}><FanHanja role="inline">{hanja}</FanHanja></FanText></span>
    : <span className={styles.letter}><FanHanja role="pair">{hanja}</FanHanja></span>;
}

export function ChristmasBasis({ copy, locale, pillars, date, dayPillar, relation }: {
  copy: BasisCopy; locale: AppLocale; pillars: BasisPillars; date: string; dayPillar: string; relation: string;
}) {
  const korean = locale === "ko";
  const columns = order.flatMap((key, index) => {
    const pillar = pillars[key];
    return pillar ? [{ key, name: copy.basisPillars[index]!, pillar }] : [];
  });
  const hanjaOf = (stem: string, branch: string) => `${stemHanja[stemLetters.indexOf(stem)]}${branchHanja[branchLetters.indexOf(branch)]}`;
  const pillarName = korean ? `${dayPillar}(${hanjaOf(dayPillar[0]!, dayPillar[1]!)})` : hanjaOf(dayPillar[0]!, dayPillar[1]!);
  const relationName = copy.relations[relation];
  return <FanDisclosure label={copy.basis}>
    <div className={styles.panel}>
      <div className={styles.grid} style={{ "--columns": columns.length } as CSSProperties}>
        {columns.map(({ key, name, pillar }) => <div key={key} className={styles.column}>
          <span className={styles.head}>
            <FanText role="meta">{name}</FanText>
            {key === "day" && <FanText role="label" className={styles.me}>{copy.basisMe}</FanText>}
          </span>
          <span className={styles.cell} data-me={key === "day" ? "" : undefined}>
            <Letter korean={korean} letter={pillar.heavenlyStem} hanja={stemHanja[stemLetters.indexOf(pillar.heavenlyStem)]!} />
          </span>
          <span className={styles.cell}>
            <Letter korean={korean} letter={pillar.earthlyBranch} hanja={branchHanja[branchLetters.indexOf(pillar.earthlyBranch)]!} />
          </span>
        </div>)}
      </div>
      <p className={styles.line}>{relationName
        ? fillCopy(copy.basisDay, { date, pillar: pillarName, relation: relationName })
        : fillCopy(copy.basisDayPlain, { date, pillar: pillarName })}</p>
    </div>
  </FanDisclosure>;
}
