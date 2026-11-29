"use client";

import { FanAction } from "@/components/fan-ui/fan-action";
import { FanText } from "@/components/fan-ui/fan-text";
import { creatorTypes, personalityCreators } from "@/features/chemi/domain/personality-match";
import { externalTestUrl, type PersonalityCopy } from "@/features/chemi/personality/copy";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { AppLocale } from "@/i18n/locales";
import styles from "./type-screen.module.css";

/** 입구: 최애 세 명의 유형을 보여 주고, 주 버튼 하나(직접 입력)와 보조 하나(간단 테스트), 가장 약한 글자 행동 하나(외부 정식 검사, 새 탭·공통 UTM·클릭 측정). */
export function TypeEntry({ copy, locale, onKnow, onQuiz }: Readonly<{ copy: PersonalityCopy; locale: AppLocale; onKnow: () => void; onQuiz: () => void }>) {
  const { ui } = copy;
  return (
    <>
      <ul className={styles.roster}>
        {personalityCreators.map((creator) => (
          <li key={creator} data-row="">
            <img className={styles.face} src={`/chemi/grow/face-${creator}-v1.webp`} width={40} height={40} alt="" />
            <FanText role="meta">{creatorName(creator, locale)}</FanText>
            <FanText role="label" className={styles.rosterType}>{creatorTypes[creator]}</FanText>
          </li>
        ))}
      </ul>
      <div className={styles.choices}>
        <FanAction variant="primary" size="lg" onClick={onKnow}>{ui.know}</FanAction>
        <FanAction variant="neutral" fullWidth onClick={onQuiz}>{ui.quiz}</FanAction>
        <span data-outbound-placement="content" data-outbound-kind="external" className={styles.choiceLink}>
          <FanAction variant="text" fullWidth href={externalTestUrl(locale)} external target="_blank" rel="noopener noreferrer">{ui.external}</FanAction>
        </span>
      </div>
    </>
  );
}
