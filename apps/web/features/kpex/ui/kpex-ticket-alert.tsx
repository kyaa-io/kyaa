"use client";
import { useId, useState, type FormEvent } from "react";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Check } from "@/components/fan-ui/fan-icons";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import type { AppLocale } from "@/i18n/locales";
import { kpexAlertInputSchema, type KpexAlertState } from "../domain";
import { kpexCopy, kpexLocale } from "../copy";
import styles from "./kpex-ticket-alert.module.css";

type Problem = "email" | "consent" | "limited" | "unavailable" | null;

/** A request that has not answered by then ends, so the button leaves its waiting state. */
const REQUEST_TIMEOUT_MS = 10_000;

/** Figma 40:405 (1440) · 40:417 (390); states 44:460. One email and one consent; the button is at least 110 wide and widens when an icon joins the label. */
export function KpexTicketAlert({ locale, rail = false }: { locale: AppLocale; rail?: boolean }) {
  const language = kpexLocale(locale);
  const t = kpexCopy[language].alert;
  const [email, setEmail] = useState("");
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<KpexAlertState>("idle");
  const [problem, setProblem] = useState<Problem>(null);
  const messageId = useId();
  const subscribed = state === "subscribed";
  const message = problem === "email" ? t.invalid : problem === "consent" ? t.needConsent : problem === "limited" ? t.limited : problem === "unavailable" ? t.unavailable : null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state === "pending" || subscribed) return;
    const parsed = kpexAlertInputSchema.safeParse({ locale: language, email, consent: true });
    if (!parsed.success) { setProblem("email"); return; }
    if (!consent) { setProblem("consent"); return; }
    setProblem(null);
    setState("pending");
    try {
      const response = await fetch("/api/kpex/ticket-alert", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(parsed.data), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      if (response.ok) { setState("subscribed"); return; }
      setState("idle");
      setProblem(response.status === 429 ? "limited" : response.status === 400 ? "email" : "unavailable");
    } catch {
      setState("idle");
      setProblem("unavailable");
    }
  }

  return <section className={styles.alert} data-rail={rail || undefined} data-figma-node="40:417 40:405" aria-labelledby={`${messageId}-title`}>
    {rail ? <FanText as="h3" role="item" id={`${messageId}-title`} className={styles.title}>{t.title}</FanText> : <FanHeading id={`${messageId}-title`}>{t.title}</FanHeading>}
    <form className={styles.form} onSubmit={submit} noValidate>
      <div className={styles.row}>
        <input
          className={styles.input} type="email" name="email" autoComplete="email" inputMode="email" maxLength={254}
          placeholder={t.email} aria-label={t.email} value={email} readOnly={subscribed}
          aria-invalid={problem === "email" || undefined} aria-describedby={message ? messageId : undefined}
          onChange={(event) => { setEmail(event.target.value); if (problem === "email" || problem === "unavailable") setProblem(null); }}
        />
        <FanAction className={subscribed ? `${styles.submit} ${styles.done}` : styles.submit} variant="neutral" type="submit" loading={state === "pending"} aria-disabled={subscribed || undefined} leadingIcon={subscribed ? <FanIcon icon={Check} size={16} className={styles.doneIcon} /> : undefined}>
          {subscribed ? t.subscribed : t.submit}
        </FanAction>
      </div>
      <p id={messageId} className={styles.message} role="alert" hidden={!message}><FanText role="meta" className={styles.messageText}>{message}</FanText></p>
      <label className={styles.consent}>
        <span className={styles.box}>
          <input className={styles.checkbox} type="checkbox" name="consent" checked={consent} disabled={subscribed} onChange={(event) => { setConsent(event.target.checked); if (problem === "consent") setProblem(null); }} aria-invalid={problem === "consent" || undefined} />
          <FanIcon icon={Check} size={16} className={styles.check} />
        </span>
        <FanText role="meta">{t.consent}</FanText>
      </label>
    </form>
  </section>;
}
