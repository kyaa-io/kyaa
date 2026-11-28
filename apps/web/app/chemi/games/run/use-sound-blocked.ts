import { useEffect, useState } from "react";
import { onGesture } from "@/features/chemi/ui/chemi-audio";
import type { RunSound } from "./sound";

/** An allowed context starts within a moment; only one still silent after this is blocked. */
const UNLOCK_GRACE_MS = 300;

/** With sound set to on, opens audio right away and again on each tap until the browser allows it. */
export function useSoundBlocked(sound: RunSound, soundOn: boolean) {
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    if (!soundOn) return;
    let timer: number | undefined;
    const check = () => {
      window.clearTimeout(timer);
      if (sound.audible()) setBlocked(false);
      else timer = window.setTimeout(() => setBlocked(!sound.audible()), UNLOCK_GRACE_MS);
    };
    const unwatch = sound.watch(check);
    const untouch = onGesture(() => { if (!sound.audible()) sound.unlock(); });
    sound.unlock();
    check();
    return () => {
      window.clearTimeout(timer);
      unwatch();
      untouch();
      setBlocked(false);
    };
  }, [sound, soundOn]);
  return soundOn && blocked;
}
