export type HomeTopBanner = "none" | "jjinfan100";

/** 홈배너1(랭킹 바로 아래) 내용: 기본은 아무것도 두지 않고, 찐팬 100 이 시작되면 KYAA_HOME_TOP_BANNER=jjinfan100 으로 그 배너 줄을 둔다. */
export function homeTopBanner(env: Record<string, string | undefined> = process.env): HomeTopBanner {
  return env.KYAA_HOME_TOP_BANNER?.trim() === "jjinfan100" ? "jjinfan100" : "none";
}
