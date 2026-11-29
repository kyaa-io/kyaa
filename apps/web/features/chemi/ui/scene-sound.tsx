"use client";

import { useEffect, useRef, useState } from "react";
import { useLoopMusic } from "./chemi-audio";
import { ChemiSoundButton } from "./chemi-sound-button";

const preference = "chemi.scene.sound";
const labels: Record<string, string> = {
  ko: "장면 소리", mn: "Үзэгдлийн дуу", en: "Scene sound", ja: "シーンの音", th: "เสียงฉาก",
  vi: "Âm thanh cảnh", id: "Suara adegan", "zh-Hans": "场景声音", "zh-Hant": "場景聲音",
  fr: "Son de la scène", es: "Sonido de la escena", pt: "Som da cena", ru: "Звук сцены",
};

/** 장면마다 한 곡씩 반복한다(기획 11-6·13-5). 출처는 public/chemi/audio/README.md. */
export const SCENE_MUSIC = {
  saju: "/chemi/audio/bgm-saju-v1.mp3",
  fortune: "/chemi/audio/bgm-fortune-v1.mp3",
  star: "/chemi/audio/bgm-star-v1.mp3",
  tarot: "/chemi/audio/bgm-tarot-v1.mp3",
} as const;

export function SceneSound({ content, locale, reveal, className }: { content: keyof typeof SCENE_MUSIC; locale: string; reveal: boolean; className?: string }) {
  const [enabled, setEnabled] = useState(false);
  const [ready, setReady] = useState(false);
  const effect = useRef<HTMLAudioElement>(null);
  const previous = useRef(false);
  const music = useLoopMusic(SCENE_MUSIC[content], enabled);
  useEffect(() => {
    try { setEnabled(localStorage.getItem(preference) === "on"); } catch { /* Session only. */ }
    setReady(true);
  }, []);
  useEffect(() => {
    if (reveal && !previous.current && enabled && effect.current) {
      effect.current.currentTime = 0;
      void effect.current.play().catch(() => {});
    }
    previous.current = reveal;
  }, [enabled, reveal]);
  function toggle() {
    const next = !enabled;
    // 누른 동작 안에서 바로 틀어야 휴대폰 브라우저가 소리를 허용한다.
    if (next) music.start();
    else { music.stop(); effect.current?.pause(); }
    setEnabled(next);
    try { localStorage.setItem(preference, next ? "on" : "off"); } catch { /* Session only. */ }
  }
  return <>
    <ChemiSoundButton className={className} locale={locale} label={labels[locale] ?? labels.en} enabled={enabled} blocked={music.blocked}
      disabled={!ready} onToggle={toggle} onRetry={music.start} />
    <audio ref={effect} src={content === "tarot" ? "/chemi/audio/card.mp3" : "/chemi/audio/reveal.mp3"} preload={enabled ? "auto" : "none"} />
  </>;
}
