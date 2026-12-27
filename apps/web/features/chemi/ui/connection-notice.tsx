"use client";

import { Suspense, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { closeFanToast, showFanToast } from "@/components/fan-ui/fan-toast";
import { parseAppLocale, type AppLocale } from "@/i18n/locales";

type Notice = { offline: string; online: string };

/** 해당 언어 문구 → 영어 → 한국어 순으로 채운다(`useReadingCopy` 와 같은 순서). 끊겼을 때만 내려받는다. */
async function readNotice(locale: AppLocale): Promise<Notice> {
  const names = locale === "ko" ? ["ko"] : locale === "en" ? ["en", "ko"] : [locale, "en", "ko"];
  const catalogs = await Promise.all(names.map(async (name) => (await import(`@/features/chemi/i18n/locales/${name}/chemi.json`)).default.readingUi));
  const pick = (key: keyof Notice) => catalogs.map((catalog) => catalog[key]).find(Boolean) as string;
  return { offline: pick("offline"), online: pick("online") };
}

/** 케미 화면에서 연결이 끊기거나 돌아오면 FanToast 기본 자리에 알린다(K-535aa4). 화면을 밀지 않는다. */
function ConnectionNotice() {
  const locale = parseAppLocale(useSearchParams().get("locale"));
  useEffect(() => {
    const notice = readNotice(locale);
    let lost = false;
    let shown = false;
    let toastId = "";
    async function goOffline() {
      lost = true;
      const copy = await notice;
      if (!lost) return;
      toastId = showFanToast({ title: copy.offline, tone: "error", duration: 8000 });
      shown = true;
    }
    async function goOnline() {
      lost = false;
      if (!shown) return;
      shown = false;
      closeFanToast(toastId);
      showFanToast({ title: (await notice).online, tone: "success" });
    }
    window.addEventListener("offline", goOffline);
    window.addEventListener("online", goOnline);
    return () => {
      window.removeEventListener("offline", goOffline);
      window.removeEventListener("online", goOnline);
    };
  }, [locale]);
  return null;
}

export function ChemiConnectionNotice() {
  return <Suspense fallback={null}><ConnectionNotice /></Suspense>;
}
