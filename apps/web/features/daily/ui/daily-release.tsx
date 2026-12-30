"use client";
import { createContext, useContext, type ReactNode } from "react";
// DEV 와 운영이 같은 이미지를 쓰므로 빌드 값이 아니라 서버 실행 환경(KYAA_DAILY_TAB)을 내려 준다.
const DailyReleaseContext = createContext(false);
export function DailyReleaseProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) { return <DailyReleaseContext.Provider value={enabled}>{children}</DailyReleaseContext.Provider>; }
export function useDailyRelease() { return useContext(DailyReleaseContext); }
