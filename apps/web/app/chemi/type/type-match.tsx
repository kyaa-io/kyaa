"use client";

import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { creatorTypes, matchPair, personalityCreators, type PersonalityCreator } from "@/features/chemi/domain/personality-match";
import { matchCards, type PersonalityCopy } from "@/features/chemi/personality/copy";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { AppLocale } from "@/i18n/locales";
import { LetterTiles } from "./type-tiles";
import styles from "./type-screen.module.css";

function CreatorFace({ creator, size }: Readonly<{ creator: PersonalityCreator; size: number }>) {
  return <img className={styles.face} src={`/chemi/grow/face-${creator}-v1.webp`} width={size} height={size} alt="" />;
}

/** 최애 고르기: 세 명. */
export function TypePick({ copy, locale, type, onChoose, onChange }: Readonly<{
  copy: PersonalityCopy; locale: AppLocale; type: string; onChoose: (creator: PersonalityCreator) => void; onChange: () => void;
}>) {
  const { ui } = copy;
  return (
    <div className={styles.pick}>
      <div className={styles.mine}><FanText role="label">{ui.yourType}</FanText><LetterTiles letters={type} size="sm" /></div>
      <FanHeading as="h2">{ui.pick}</FanHeading>
      <div className={styles.choices}>
        {personalityCreators.map((creator) => (
          <FanAction key={creator} variant="neutral" fullWidth leadingIcon={<CreatorFace creator={creator} size={32} />} onClick={() => onChoose(creator)}>
            {creatorName(creator, locale)}
          </FanAction>
        ))}
      </div>
      <FanAction variant="text" onClick={onChange}>{ui.changeType}</FanAction>
    </div>
  );
}

/** 내 4글자 × 최애 4글자의 다섯 칸: 가져오는 것 → 대화 모양 → 부딪히는 곳과 푸는 법 → 일상 장면 → 최애 한마디. 점수·등급 없음. */
export function TypeMatch({ copy, locale, type, creator, onBonus, onOther, onChange }: Readonly<{
  copy: PersonalityCopy; locale: AppLocale; type: string; creator: PersonalityCreator;
  onBonus: () => void; onOther: () => void; onChange: () => void;
}>) {
  const { ui, match } = copy;
  const pair = matchPair(type, creator);
  const cards = pair && matchCards(match, pair);
  const name = creatorName(creator, locale);
  if (!pair || !cards) return null;
  return (
    <div className={styles.match}>
      <div className={styles.versus}>
        <div><FanText role="label">{ui.me}</FanText><LetterTiles letters={type} size="sm" /></div>
        <div><FanText role="label">{name}</FanText><LetterTiles letters={creatorTypes[creator]} size="sm" /></div>
      </div>
      <FanHeading as="h2">{cards.shapeName}</FanHeading>
      <FanSurface appearance="plain" className={styles.cards}>
        <section>
          <FanHeading as="h3">{ui.bringTitle}</FanHeading>
          <FanText as="p" role="body"><strong>{ui.me}</strong> {cards.mine}</FanText>
          <FanText as="p" role="body"><strong>{name}</strong> {cards.creator}</FanText>
        </section>
        <section>
          <FanHeading as="h3">{ui.talkTitle}</FanHeading>
          <FanText as="p" role="body">{cards.talk} {cards.spice}</FanText>
        </section>
        <section>
          <FanHeading as="h3">{ui.clashTitle}</FanHeading>
          <FanText as="p" role="body">{cards.pair.clash}</FanText>
          <FanHeading as="h3">{ui.fixTitle}</FanHeading>
          <FanText as="p" role="body">{cards.pair.fix}</FanText>
        </section>
        <section>
          <FanHeading as="h3">{ui.sceneTitle}</FanHeading>
          <FanText as="p" role="body">{cards.pair.scene}</FanText>
        </section>
        <section className={styles.line}>
          <CreatorFace creator={creator} size={48} />
          <div>
            <FanHeading as="h3">{ui.lineTitle.replace("{name}", name)}</FanHeading>
            <FanText as="p" role="body">{cards.pair.line}</FanText>
          </div>
        </section>
      </FanSurface>
      <div className={styles.actions}>
        <FanAction variant="primary" size="lg" onClick={onBonus}>{ui.bonusStart}</FanAction>
        <FanAction variant="neutral" fullWidth onClick={onOther}>{ui.otherCreator}</FanAction>
        <FanAction variant="text" onClick={onChange}>{ui.changeType}</FanAction>
      </div>
    </div>
  );
}
