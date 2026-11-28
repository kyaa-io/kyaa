"use client";
import { createContext, useContext, type ReactNode } from "react";
// 광고 클릭 보상은 서버 실행 환경 KYAA_AD_CLICK_REWARD_ENABLED 로 켠다(마일리지가 나가는 보상이라 값이 없으면 꺼짐).
// 꺼져 있으면 배너에 보상 표시가 없고 보상 API 를 부르지 않는다. API 도 같은 값으로 404 를 답한다.
const AdRewardReleaseContext = createContext(false);
export function AdRewardReleaseProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) { return <AdRewardReleaseContext.Provider value={enabled}>{children}</AdRewardReleaseContext.Provider>; }
export function useAdRewardRelease() { return useContext(AdRewardReleaseContext); }
