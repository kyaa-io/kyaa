"use client";

import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import styles from "./wave-meeting.module.css";

type GalleryState = { empty: boolean; setEmpty: (empty: boolean) => void };
const GalleryContext = createContext<GalleryState>({ empty: false, setEmpty: () => {} });

/** The body column of a meeting home. It carries one fact between the gallery and the section tabs: the gallery has nothing to show, so neither its section nor its tab is drawn. */
export function WaveMeetingBody({ children }: { children: ReactNode }) {
  const [empty, setEmpty] = useState(false);
  const value = useMemo(() => ({ empty, setEmpty }), [empty]);
  return <GalleryContext.Provider value={value}><div className={styles.body}>{children}</div></GalleryContext.Provider>;
}

export function useWaveGalleryState(): GalleryState {
  return useContext(GalleryContext);
}
