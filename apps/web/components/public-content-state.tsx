"use client";

import { messages as localizedMessages } from "@/i18n/catalogs/components__public-content-state";
import { additionalLocales, mongolianOrEnglish } from "@/i18n/messages";
import Link from "./fan-ui/hover-prefetch-link";
import { useAppLocale } from "./locale-provider";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import styles from "./public-content-state.module.css";

type PublicContentStateProps =
  | Readonly<{ state: "loading"; scope: "home" | "directory" | "celebrity" }>
  | Readonly<{ state: "error"; scope: "home" | "directory" | "celebrity"; retry: () => void }>;

const labels = {
  ko: {
    loading: { home: "오늘의 공개 콘텐츠를 불러오고 있어요.", directory: "공개 셀럽 목록을 불러오고 있어요.", celebrity: "공개 팬페이지를 불러오고 있어요." },
    error: { home: "홈 콘텐츠를 불러오지 못했어요.", directory: "공개 셀럽 목록을 불러오지 못했어요.", celebrity: "팬페이지를 불러오지 못했어요." },
    help: "연결 상태를 확인한 뒤 다시 시도해 주세요.", retry: "다시 시도", home: "홈으로",
  },
  get mn() { return mongolianOrEnglish(this.en, (translationLocale) => ({
    loading: { home: localizedMessages.mc682364494a9[translationLocale], directory: localizedMessages.mc260cdb175f9[translationLocale], celebrity: localizedMessages.m530ad8bcd8fa[translationLocale] },
    error: { home: localizedMessages.md38bdebbbc0e[translationLocale], directory: localizedMessages.m2611c2710a3f[translationLocale], celebrity: localizedMessages.m412da821b210[translationLocale] },
    help: localizedMessages.mebdcf05b2700[translationLocale], retry: localizedMessages.m88fc442f5cc1[translationLocale], home: localizedMessages.m0c8d0106a5d0[translationLocale],
  })); },
  en: {
    loading: { home: "Loading today's published content.", directory: "Loading published celebrities.", celebrity: "Loading the published fan page." },
    error: { home: "We couldn't load the home content.", directory: "We couldn't load the published celebrities.", celebrity: "We couldn't load this fan page." },
    help: "Check your connection and try again.", retry: "Try again", home: "Go home",
  },

  ...additionalLocales((translationLocale) => ({
    loading: { home: localizedMessages.mc682364494a9[translationLocale], directory: localizedMessages.mc260cdb175f9[translationLocale], celebrity: localizedMessages.m530ad8bcd8fa[translationLocale] },
    error: { home: localizedMessages.md38bdebbbc0e[translationLocale], directory: localizedMessages.m2611c2710a3f[translationLocale], celebrity: localizedMessages.m412da821b210[translationLocale] },
    help: localizedMessages.mebdcf05b2700[translationLocale], retry: localizedMessages.m88fc442f5cc1[translationLocale], home: localizedMessages.m0c8d0106a5d0[translationLocale],
  }))
} as const;

export function PublicContentState(props: PublicContentStateProps) {
  const { locale } = useAppLocale();
  const t = labels[locale];
  return <main className={styles.page} aria-live="polite" aria-busy={props.state === "loading"}>
    <div className={styles.state} role={props.state === "error" ? "alert" : "status"}>
      <span className={styles.wordmark}>kyaa</span>
      <h1 className={props.state === "loading" ? styles.srOnly : undefined}>{props.state === "loading" ? t.loading[props.scope] : t.error[props.scope]}</h1>
      {props.state === "loading" ? <FanSkeleton width={160} height={16} /> : <><p>{t.help}</p><div className={styles.actions}><FanAction onClick={props.retry}>{t.retry}</FanAction><Link href={`/?locale=${locale}`}>{t.home}</Link></div></>}
    </div>
  </main>;
}
