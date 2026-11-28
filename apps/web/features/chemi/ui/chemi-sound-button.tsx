"use client";

import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { Volume2, VolumeX } from "@/components/fan-ui/fan-icons";
import { FanText } from "@/components/fan-ui/fan-text";
import { SOUND_BUTTON } from "./chemi-audio";
import styles from "./chemi-sound-button.module.css";

export const TAP_FOR_SOUND: Record<string, string> = {
  ko: "눌러서 소리 켜기", mn: "Дарж дуу асаах", en: "Tap for sound", ja: "タップで音を出す",
  "zh-Hans": "点按开启声音", "zh-Hant": "點按開啟聲音", es: "Toca para oír", id: "Ketuk untuk suara",
  vi: "Chạm để bật tiếng", th: "แตะเพื่อเปิดเสียง", pt: "Toque para ouvir", fr: "Touchez pour le son",
  ru: "Включить звук",
};

/**
 * 케미 공통 소리 버튼. 켜짐 모양은 소리가 날 수 있을 때만 쓴다.
 * 설정은 켬인데 소리가 막혀 있으면(`blocked`) 꺼짐 아이콘과 ‘눌러서 소리 켜기’를 보이고,
 * 누르면 설정을 바꾸지 않고 다시 튼다.
 */
export function ChemiSoundButton({ locale, label, enabled, blocked, disabled, className, onToggle, onRetry }: {
  locale: string; label: string; enabled: boolean; blocked: boolean; disabled?: boolean; className?: string;
  onToggle: () => void; onRetry: () => void;
}) {
  const silent = enabled && blocked;
  const on = enabled && !blocked;
  const tap = TAP_FOR_SOUND[locale] ?? TAP_FOR_SOUND.en;
  return <FanIconButton
    {...{ [SOUND_BUTTON]: "" }}
    className={[className, silent ? styles.silent : ""].filter(Boolean).join(" ") || undefined}
    disabled={disabled}
    aria-label={silent ? tap : label}
    aria-pressed={on}
    onClick={silent ? onRetry : onToggle}
  >
    <FanIcon icon={on ? Volume2 : VolumeX} />
    {silent && <FanText role="label" className={styles.tap}>{tap}</FanText>}
  </FanIconButton>;
}
