"use client";

import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { creatorTypes, personalityCreators } from "@/features/chemi/domain/personality-match";
import { externalTestUrl, type PersonalityCopy } from "@/features/chemi/personality/copy";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { AppLocale } from "@/i18n/locales";
import { LetterTiles } from "./type-tiles";
import styles from "./type-screen.module.css";

/** 입구 세 갈래: 직접 입력 · 간단 테스트 · 외부 정식 검사(새 탭, 공통 UTM·클릭 측정). */
export function TypeEntry({ copy, locale, onKnow, onQuiz }: Readonly<{ copy: PersonalityCopy; locale: AppLocale; onKnow: () => void; onQuiz: () => void }>) {
  const { ui } = copy;
  return (
    <>
    <div className={styles.choices}>
      <FanAction variant="neutral" fullWidth onClick={onKnow}>{ui.know}</FanAction>
      <FanAction variant="neutral" fullWidth onClick={onQuiz}>{ui.quiz}</FanAction>
      <span data-outbound-placement="content" data-outbound-kind="external" className={styles.choiceLink}>
        <FanAction variant="neutral" fullWidth href={externalTestUrl(locale)} external target="_blank" rel="noopener noreferrer">{ui.external}</FanAction>
      </span>
    </div>
    <FanSurface appearance="list" className={styles.roster}>
      <ul>
        {personalityCreators.map((creator) => (
          <li key={creator} data-row="">
            <img className={styles.face} src={`/chemi/grow/face-${creator}-v1.webp`} width={40} height={40} alt="" />
            <FanText role="item" className={styles.grow}>{creatorName(creator, locale)}</FanText>
            <LetterTiles letters={creatorTypes[creator]} size="sm" />
          </li>
        ))}
      </ul>
    </FanSurface>
    </>
  );
}
