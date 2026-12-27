"use client";

import { Check, Mail } from "@/components/fan-ui/fan-icons";
import { useEffect, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { FanText } from "@/components/fan-ui/fan-text";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { useChemiFeatures } from "@/features/chemi/domain/features";
import { useReadingCopy } from "@/features/chemi/i18n/reading-ui";
import styles from "./tomorrow-remind.module.css";

export type RemindContent = "saju" | "fortune" | "star" | "tarot";

/**
 * 오늘 무료 판을 다 쓴 화면의 '내일 알려 줘'(메일 알림 신청). 운세·별자리·타로의 한도 화면이 함께 쓴다.
 * 신청은 게임·질문하기와 같은 /api/chemi/reminders 로 보내고, 이미 신청했으면 처음부터 신청한 상태로 보인다.
 * 이 기능이 닫힌 환경(운영)에서는 아무것도 그리지 않는다.
 */
export function TomorrowRemind({ content, headers }: { content: RemindContent; headers: () => Promise<Record<string, string>> }) {
  const { reminders } = useChemiFeatures();
  const text = useReadingCopy();
  const [reminded, setReminded] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!reminders) return;
    const controller = new AbortController();
    void (async () => {
      const response = await fetch(`/api/chemi/reminders?content=${content}`, { headers: await headers(), signal: controller.signal });
      if (!response.ok) return;
      const body = (await response.json()) as { reminded?: boolean };
      if (!controller.signal.aborted && body.reminded === true) setReminded(true);
    })().catch(() => undefined);
    return () => controller.abort();
    // headers 는 같은 로그인이면 같은 값이다: 새 함수라고 다시 묻지 않는다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reminders, content]);

  if (!reminders) return null;
  if (reminded)
    return (
      <span className={styles.status} role="status">
        <FanIcon icon={Check} size={16} />
        <FanText role="label">{text("remindDone")}</FanText>
      </span>
    );

  async function remind() {
    setBusy(true);
    try {
      const response = await fetch("/api/chemi/reminders", { method: "POST", headers: await headers(), body: JSON.stringify({ kind: "tomorrow", content }) });
      if (response.ok) {
        setReminded(true);
        return;
      }
      const code = ((await response.json().catch(() => ({}))) as { error?: { code?: string } }).error?.code;
      showFanToast({ title: text(code === "CHEMI_MAIL_UNVERIFIED" ? "askRemindNoMail" : "askRemindFailed"), tone: "error" });
    } catch {
      showFanToast({ title: text("askRemindFailed"), tone: "error" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <FanAction variant="text" leadingIcon={<FanIcon icon={Mail} />} loading={busy} onClick={() => void remind()}>
      {text("askRemind")}
    </FanAction>
  );
}
