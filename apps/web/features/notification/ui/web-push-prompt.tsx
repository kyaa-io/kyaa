"use client";

import { useCallback, useEffect, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanDisplay } from "@/components/fan-ui/fan-display";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Check } from "@/components/fan-ui/fan-icons";
import { sendGa4Event } from "@/features/analytics/client/ga4-client";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { webPushPromptText } from "@/i18n/catalogs/web-push-prompt";
import type { AppLocale } from "@/i18n/locales";
import { enablePushNotifications, webPushAvailability, type PushPromptSource } from "./push-subscription";
import styles from "./web-push-prompt.module.css";

/** 거절('나중에')하면 이 기간 동안 다시 묻지 않는다. */
export const WEB_PUSH_PROMPT_SNOOZE_MS = 7 * 24 * 60 * 60 * 1000;
const SNOOZE_KEY = "kyaa:web-push:snoozed-until";

const snoozed = (now = Date.now()) => {
  try { return Number(window.localStorage.getItem(SNOOZE_KEY)) > now; } catch { return false; }
};
const snooze = (now = Date.now()) => {
  try { window.localStorage.setItem(SNOOZE_KEY, String(now + WEB_PUSH_PROMPT_SNOOZE_MS)); } catch { /* 저장소 없음: 이번 화면에서만 */ }
};

type Phase = "hidden" | "ask" | "install" | "pending" | "done" | "failed";

/**
 * 의미 있는 행동 직후(응모 · 최애 고르기)에만 놓는다. 페이지를 열자마자 묻지 않고, 서버가 묻는 쪽(회원 ID 해시 50:50)이라고
 * 알려 주고, 이미 켰거나 7일 안에 미뤘거나 브라우저에서 막았으면 아무것도 그리지 않는다.
 * '알림 받기'를 눌러야 브라우저 허락 창이 뜬다.
 */
export function WebPushPrompt({ locale, source }: Readonly<{ locale: AppLocale; source: Exclude<PushPromptSource, "settings"> }>) {
  const { authenticated, getAccessToken } = useByUsAuth();
  const [phase, setPhase] = useState<Phase>("hidden");
  const text = (key: Parameters<typeof webPushPromptText>[1]) => webPushPromptText(locale, key);

  useEffect(() => {
    if (!authenticated || snoozed()) return;
    const availability = webPushAvailability();
    if (availability === "blocked" || availability === "unsupported") return;
    let live = true;
    void (async () => {
      try {
        const token = await getAccessToken();
        if (!token) return;
        const response = await fetch("/api/notifications/web-push", { cache: "no-store", headers: { authorization: `Bearer ${token}` } });
        if (!response.ok) return;
        const body: unknown = await response.json();
        if (!live || !body || typeof body !== "object" || !("prompt" in body) || body.prompt !== true) return;
        setPhase(availability === "install" ? "install" : "ask");
        sendGa4Event("web_push_prompt", { action: "shown", source });
      } catch { /* 못 읽으면 묻지 않는다 */ }
    })();
    return () => { live = false; };
  }, [authenticated, getAccessToken, source]);

  const accept = useCallback(async () => {
    sendGa4Event("web_push_prompt", { action: "accept", source });
    setPhase("pending");
    const result = await enablePushNotifications(getAccessToken, source);
    if (result === "subscribed") { sendGa4Event("web_push_prompt", { action: "granted", source }); setPhase("done"); return; }
    if (result === "denied") { sendGa4Event("web_push_prompt", { action: "denied", source }); snooze(); setPhase("hidden"); return; }
    sendGa4Event("web_push_prompt", { action: "failed", source });
    setPhase("failed");
  }, [getAccessToken, source]);

  const later = useCallback(() => {
    sendGa4Event("web_push_prompt", { action: "later", source });
    snooze();
    setPhase("hidden");
  }, [source]);

  if (phase === "hidden") return null;
  if (phase === "done") {
    return <div className={styles.prompt} data-web-push-prompt="done" role="status">
      <p className={styles.done}><FanIcon icon={Check} size={16} /><FanDisplay role="strong">{text("done")}</FanDisplay></p>
    </div>;
  }
  if (phase === "install") {
    return <div className={styles.prompt} data-web-push-prompt="install">
      <FanDisplay role="body" as="p" className={styles.question}>{text("install")}</FanDisplay>
      <div className={styles.actions}><FanAction type="button" variant="text" size="sm" onClick={later}>{text("later")}</FanAction></div>
    </div>;
  }
  return <div className={styles.prompt} data-web-push-prompt={phase}>
    <FanDisplay role="strong" as="p" className={styles.question}>{text("ask")}</FanDisplay>
    <div className={styles.actions}>
      <FanAction type="button" variant="neutral" size="sm" disabled={phase === "pending"} onClick={() => void accept()}>{text("allow")}</FanAction>
      <FanAction type="button" variant="text" size="sm" disabled={phase === "pending"} onClick={later}>{text("later")}</FanAction>
    </div>
    {phase === "failed" && <p className={styles.error} role="alert"><FanDisplay role="caption">{text("failed")}</FanDisplay></p>}
  </div>;
}
