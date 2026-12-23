"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import styles from "./popup-stamp.module.css";

const StampBurstCanvas = dynamic(() => import("./stamp-burst-canvas"), { ssr: false });

async function motionAllowed() {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;
  if ((navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  const { canRunCapsuleMachine } = await import("@/features/capsule-machine/gpu");
  return canRunCapsuleMachine();
}

/** The check-in moment. Without motion (reduced motion, no hardware WebGL 2, data saver) the stamped row alone shows it. */
export function StampBurst({ burst, onDone }: { burst: { key: number; label: string } | null; onDone: () => void }) {
  const [allowed, setAllowed] = useState<boolean | null>(null);
  useEffect(() => {
    if (!burst || allowed !== null) return;
    let active = true;
    void motionAllowed().catch(() => false).then(value => { if (active) setAllowed(value); });
    return () => { active = false; };
  }, [burst, allowed]);
  useEffect(() => { if (burst && allowed === false) onDone(); }, [burst, allowed, onDone]);
  if (!burst || !allowed) return null;
  return <div className={styles.burst} data-art="stamp"><StampBurstCanvas key={burst.key} label={burst.label} onDone={onDone} /></div>;
}
