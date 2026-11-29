"use client";

import { SceneVideo } from "@/features/chemi/ui/scene-video";
import { FanAction, fanActionClassName } from "@/components/fan-ui/fan-action";
import Link from "@/components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { useEffect, useId, useState, type Dispatch, type SetStateAction } from "react";
import { entries } from "./contents";
import type { HomeCopy } from "./home";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanIconButton } from "@/components/fan-ui/fan-icon-button";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Pause, Play } from "@/components/fan-ui/fan-icons";
import { choiceContentOf, type ChoiceContent } from "@/features/chemi/ui/creator-choice";
import styles from "./home.module.css";

const images = {
  christmas: "christmas/pc-27x8.webp",
  fortune: "fortune/fortune-elina-wide-v2.webp",
  saju: "saju/saju-changha-wide-v1.webp",
  zodiac: "star/hero-elina-l-v1.webp",
  tarot: "tarot/scene-yuna-l.webp",
  pair: "banner-match.webp",
  run: "banner-run.webp",
} satisfies Record<(typeof entries)[number][0] | "christmas", string>;

/**
 * 배너 반복 영상 판(`chemi-banner-<id>-loop-<판>`). 첫·끝 프레임이 지금 배너 그림과 같은 판만 넣고, null 이면 그림만 보인다.
 * 운세·사주·타로·별자리 v3 = 수채·파스텔 새 원화(11/25 사용자 선택)로 만든 판. 그림을 바꾸면 영상도 함께 새 판으로 바꾼다.
 */
const videoVersion = { christmas: null, fortune: "v3", saju: "v3", zodiac: "v3", tarot: "v3", pair: "v1", run: "v1" } satisfies Record<(typeof entries)[number][0] | "christmas", string | null>;

export function HomeBanner({
  activities,
  index,
  setIndex,
  copy,
  onChoose,
}: {
  activities: readonly { id: keyof typeof images; type: "games" | "readings"; href: string | null }[];
  index: number;
  setIndex: Dispatch<SetStateAction<number>>;
  copy: HomeCopy;
  /** 풀이 배너를 누르면 이동 대신 이 목록 위에서 최애 고르기를 연다. */
  onChoose?: (content: ChoiceContent) => void;
}) {
  const [paused, setPaused] = useState(false);
  const [pointerInside, setPointerInside] = useState("");
  const [keyboardFocus, setKeyboardFocus] = useState(false);
  const resting = paused || pointerInside || keyboardFocus;
  const { id, href, type } = activities[index];
  const titleId = useId();
  useEffect(() => {
    if (resting) return;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let timer: number;
    const update = () => {
      window.clearInterval(timer);
      if (!motion.matches) {
        timer = window.setInterval(() => setIndex(value => (value + 1) % activities.length), 6000);
      }
    };
    update();
    motion.addEventListener("change", update);
    return () => {
      window.clearInterval(timer);
      motion.removeEventListener("change", update);
    };
  }, [activities.length, index, resting, setIndex]);
  return (
    <section className={styles.banner} onFocus={event => setKeyboardFocus(event.target.matches(":focus-visible"))} onBlur={() => setKeyboardFocus(false)}
      onPointerEnter={event => setPointerInside(event.pointerType)} onPointerLeave={() => setPointerInside("")}
      onPointerUp={event => { if (event.pointerType !== "mouse") setPointerInside(""); }} onPointerCancel={() => setPointerInside("")}>
      <div className={styles.artwork} data-content={id}>
        <img src={`/chemi/${images[id]}`} alt="" />
        {id === "christmas" && <SceneVideo src="/chemi/christmas/loop" paused={Boolean(pointerInside && pointerInside !== "mouse")} freezeFrame={paused} />}
        {videoVersion[id] && <SceneVideo src={`/public-assets/cms-assets/chemi/video/chemi-banner-${id}-loop-${videoVersion[id]}`} paused={Boolean(pointerInside && pointerInside !== "mouse")} freezeFrame={paused} objectPosition={id === "tarot" || id === "zodiac" ? "center top" : "center"} />}
        <div className={styles.caption}>
          <div><span>{copy[type]}</span><div className={styles.faces}>{["changha", "elina", "yuna"].map(person => <img key={person} alt="" src={`/chemi/grow/face-${person}-v1.webp`} />)}</div><FanHeading as="h1" id={titleId}>{copy[id]}</FanHeading></div>
          {href ? (
            <span className={`${fanActionClassName("primary")} ${styles.cta}`} aria-hidden="true" data-banner-cta data-fan-action-emphasis="primary">{copy.start}</span>
          ) : (
            <small>{copy.ready}</small>
          )}
        </div>
        {/* 배너 전체가 하나의 링크다(사용자 11/29). 버튼은 그림만이고, 점과 일시정지는 그림 밖이라 링크를 타지 않는다. */}
        {href ? <Link className={styles.cardLink} href={href as Route} aria-label={copy.start} aria-describedby={titleId} data-banner-link onClick={(event) => {
          const content = choiceContentOf(href);
          if (!onChoose || !content || event.defaultPrevented || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          onChoose(content);
        }} /> : null}
      </div>
      <div className={styles.dots}>
        {activities.map(({ id: key }, n) => <FanAction size="sm" key={key} type="button" ariaLabel={copy[key]} aria-pressed={n === index} onClick={() => { setIndex(n); }}><span aria-hidden="true" /></FanAction>)}
        <FanIconButton className={styles.pause} aria-label={paused ? copy.resume : copy.pause} onClick={() => setPaused(value => !value)}>
          <FanIcon icon={paused ? Play : Pause} />
        </FanIconButton>
      </div>
    </section>
  );
}
