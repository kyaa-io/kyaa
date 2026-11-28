"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** 소리 버튼 자신의 눌림은 버튼이 처리한다. 첫 터치 듣기가 먼저 틀면 같은 눌림이 곧바로 끄게 된다. */
export const SOUND_BUTTON = "data-chemi-sound";

/** 브라우저가 소리를 허용하는 사용자 동작. 터치의 pointerdown 은 허용 동작이 아니라 손을 뗄 때를 듣는다. */
const GESTURES = ["pointerup", "touchend", "click", "keydown"] as const;
const FADE_MS = 1000;
const FADE_STEP_MS = 50;

export function onGesture(run: () => void) {
  const listen = (event: Event) => {
    if (!(event.target instanceof Element && event.target.closest(`[${SOUND_BUTTON}]`))) run();
  };
  GESTURES.forEach((type) => window.addEventListener(type, listen, true));
  return () => GESTURES.forEach((type) => window.removeEventListener(type, listen, true));
}

/**
 * 반복 배경음 하나. `wanted` 인 동안 `src` 를 틀고, 탭이 가려지면 멈췄다가 돌아오면 잇는다.
 * `blocked` 는 틀려고 했지만 소리가 나지 않는 상태(자동 재생 차단·파일을 못 받음)이며,
 * 화면의 다음 터치나 `start()` 로 다시 시도한다.
 */
export function useLoopMusic(src: string, wanted: boolean, volume = 1) {
  const song = useRef<HTMLAudioElement | null>(null);
  const [blocked, setBlocked] = useState(false);
  const fade = useRef<number | undefined>(undefined);
  const live = useRef({ wanted, src, volume });
  live.current = { wanted, src, volume };

  const start = useCallback(() => {
    if (document.hidden) return;
    const { src, volume } = live.current;
    let player = song.current;
    if (!player) {
      player = song.current = new Audio();
      player.loop = true;
      player.preload = "auto";
      player.addEventListener("playing", () => setBlocked(false));
      player.addEventListener("error", () => setBlocked(true));
    }
    if (player.getAttribute("src") !== src) player.setAttribute("src", src);
    else if (player.error) player.load();
    if (!player.paused) return;
    window.clearInterval(fade.current);
    // iOS 는 volume 을 바꿀 수 없어 커지는 구간 없이 파일 음량으로 난다.
    player.volume = 0;
    const playing = player;
    let step = 0;
    fade.current = window.setInterval(() => {
      step += 1;
      playing.volume = Math.min(volume, (volume * step * FADE_STEP_MS) / FADE_MS);
      if (step * FADE_STEP_MS >= FADE_MS) window.clearInterval(fade.current);
    }, FADE_STEP_MS);
    void Promise.resolve(playing.play()).then(
      () => setBlocked(false),
      // 멈춤이나 곡 바꾸기가 재생 요청을 끊은 것은 막힌 것이 아니다.
      (error: unknown) => { if ((error as { name?: string } | null)?.name !== "AbortError") setBlocked(true); },
    );
  }, []);

  const stop = useCallback(() => {
    window.clearInterval(fade.current);
    song.current?.pause();
  }, []);

  useEffect(() => {
    if (!wanted) {
      setBlocked(false);
      return;
    }
    start();
    // 파일을 못 받은 audio 는 paused 가 false 로 남을 수 있어 오류도 함께 본다.
    const retry = onGesture(() => { if (song.current?.paused || song.current?.error) start(); });
    const visibility = () => (document.hidden ? stop() : start());
    document.addEventListener("visibilitychange", visibility);
    return () => {
      retry();
      document.removeEventListener("visibilitychange", visibility);
      stop();
    };
  }, [src, wanted, start, stop]);

  return { blocked: wanted && blocked, start, stop };
}
