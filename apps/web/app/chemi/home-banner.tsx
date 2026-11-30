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
  christmas: "christmas/pc-27x8-v2.webp",
  newyear: "newyear/pc-27x8.webp",
  fortune: "fortune/fortune-dosa-pc-27x8-v5.webp",
  saju: "saju/saju-hanbok-pc-27x8-v5.webp",
  zodiac: "star/star-webtoon-pc-27x8-v4.webp",
  tarot: "tarot/tarot-webtoon-pc-27x8-v4.webp",
  pair: "banner-match.webp",
  run: "banner-run.webp",
} satisfies Record<(typeof entries)[number][0] | "christmas" | "newyear", string>;

/**
 * 64rem 아래(배너 9:4)에서 쓰는 웹툰 원화. 위 `images` 는 PC 27:8 자리에 맞춰 그린 판이라 얼굴 위가 잘리지 않는다(사용자 11/30 195738).
 * 운세 = 보라 도포·검은 갓 도사, 사주 = 한복(K-9eca39). 휴대폰 판은 반복 영상의 첫 프레임이라 영상이 시작될 때 그림이 튀지 않는다.
 */
const narrowImages: Partial<Record<keyof typeof images, string>> = {
  christmas: "christmas/mobile-9x4-v2.webp",
  fortune: "fortune/fortune-dosa-mobile-9x4-v5.webp",
  saju: "saju/saju-hanbok-mobile-9x4-v5.webp",
  zodiac: "star/star-webtoon-mobile-9x4-v4.webp",
  tarot: "tarot/tarot-webtoon-mobile-9x4-v4.webp",
};

/**
 * 배너 반복 영상 판(`chemi-banner-<id>-loop-<판>`). 첫·끝 프레임이 휴대폰 배너 그림과 같은 판만 넣고, null 이면 그림만 보인다.
 * v4 = 웹툰 원화(9:4, 1404×624), v5 = 운세 도사·사주 한복(9:4, 1600×712). 생성 영상은 PC 1440 배너(1048px, 2배 밀도 2096px)보다 작아 정지 그림보다 흐리므로 48rem 아래에서만 튼다(사용자 11/30 195740).
 */
const videoVersion = { christmas: null, newyear: null, fortune: "v5", saju: "v5", zodiac: "v4", tarot: "v4", pair: "v1", run: "v1" } satisfies Record<(typeof entries)[number][0] | "christmas" | "newyear", string | null>;

export function HomeBanner({
  seasonalTitle,
  activities,
  index,
  setIndex,
  copy,
  onChoose,
}: {
  seasonalTitle?: string;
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
  const title = (key: keyof typeof images) => key === "newyear" ? seasonalTitle : copy[key];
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
        {narrowImages[id] ? (
          <picture>
            <source media="(min-width: 64rem)" srcSet={`/chemi/${images[id]}`} />
            <img src={`/chemi/${narrowImages[id]}`} alt="" />
          </picture>
        ) : <img src={`/chemi/${images[id]}`} alt="" />}
        {id === "christmas" && <SceneVideo src="/chemi/christmas/loop" mobileOnly paused={Boolean(pointerInside && pointerInside !== "mouse")} freezeFrame={paused} />}
        {id === "newyear" && <SceneVideo src="/chemi/newyear/loop" mobileOnly paused={Boolean(pointerInside && pointerInside !== "mouse")} freezeFrame={paused} />}
        {videoVersion[id] && <SceneVideo src={`/public-assets/cms-assets/chemi/video/chemi-banner-${id}-loop-${videoVersion[id]}`} mobileOnly paused={Boolean(pointerInside && pointerInside !== "mouse")} freezeFrame={paused} objectPosition={id === "tarot" || id === "zodiac" ? "center top" : "center"} />}
        <div className={styles.caption}>
          <div><span>{copy[type]}</span><div className={styles.faces}>{["changha", "elina", "yuna"].map(person => <img key={person} alt="" src={`/chemi/grow/face-${person}-v1.webp`} />)}</div><FanHeading as="h1" id={titleId}>{title(id)}</FanHeading></div>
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
        {activities.map(({ id: key }, n) => <FanAction size="sm" key={key} type="button" ariaLabel={title(key)} aria-pressed={n === index} onClick={() => { setIndex(n); }}><span aria-hidden="true" /></FanAction>)}
        <FanIconButton className={styles.pause} aria-label={paused ? copy.resume : copy.pause} onClick={() => setPaused(value => !value)}>
          <FanIcon icon={paused ? Play : Pause} />
        </FanIconButton>
      </div>
    </section>
  );
}
