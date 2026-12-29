"use client";
import { createContext, useContext, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanDialog } from "@/components/fan-ui/fan-dialog";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import type { AppLocale } from "@/i18n/locales";
import { kpexCategoryKeys, kpexInterests, kpexLeadInputSchema, type KpexCategory, type KpexInterest, type KpexLeadField } from "../domain";
import { kpexCopy, kpexLocale } from "../copy";
import styles from "./kpex-lead-form.module.css";

type Draft = { interest: KpexInterest | null; company: string; name: string; email: string; phone: string; categories: KpexCategory[]; message: string; consent: boolean };
const emptyDraft: Draft = { interest: null, company: "", name: "", email: "", phone: "", categories: [], message: "", consent: false };
type Problem = KpexLeadField | "limited" | "unavailable" | null;
type State = "editing" | "pending" | "accepted" | "duplicate";
const REQUEST_TIMEOUT_MS = 15_000;
const fields: readonly KpexLeadField[] = ["interest", "company", "name", "email", "phone", "consent"];

const LeadContext = createContext<((interest?: KpexInterest) => void) | null>(null);

export function KpexLeadButton({ interest, ...action }: { interest?: KpexInterest; variant?: "primary" | "neutral"; size?: "sm"; className?: string; trailingIcon?: ReactNode; children: ReactNode }) {
  const open = useContext(LeadContext);
  if (!open) throw new Error("KpexLeadButton must be used inside KpexLeadProvider");
  return <FanAction {...action} onClick={() => open(interest)} />;
}

/** The KPEX recruiting form. Figma 51:413·51:552 (default), 51:476·51:615 (error), 51:540·51:679 (received). */
export function KpexLeadProvider({ locale, children }: { locale: AppLocale; children: ReactNode }) {
  const copy = kpexCopy[kpexLocale(locale)];
  const t = copy.lead;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [state, setState] = useState<State>("editing");
  const [problem, setProblem] = useState<Problem>(null);
  const attempt = useRef<{ fingerprint: string; key: string } | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const id = useId();
  const done = state === "accepted" || state === "duplicate";

  // The field the message is about takes focus, which also scrolls it into the dialog; the message sits right under it.
  useEffect(() => {
    if (!problem) return;
    form.current?.querySelector<HTMLElement>(`[data-field="${problem}"]`)?.focus();
    form.current?.querySelector(`#${CSS.escape(`${id}-error`)}`)?.scrollIntoView({ block: "nearest" });
  }, [problem, id]);

  const show = (interest?: KpexInterest) => {
    if (interest) setDraft((current) => ({ ...current, interest }));
    if (done) setState("editing");
    setProblem(null);
    setOpen(true);
  };
  function update<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft((current) => ({ ...current, [key]: value }));
    setProblem(null);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (state !== "editing") return;
    const payload = {
      locale, interest: draft.interest, company: draft.company, name: draft.name, email: draft.email,
      ...(draft.phone.trim() ? { phone: draft.phone } : {}), categories: draft.categories,
      ...(draft.message.trim() ? { message: draft.message } : {}), consent: draft.consent,
    };
    const fingerprint = JSON.stringify(payload);
    const key = attempt.current?.fingerprint === fingerprint ? attempt.current.key : window.crypto.randomUUID();
    const parsed = kpexLeadInputSchema.safeParse({ idempotencyKey: key, ...payload });
    if (!parsed.success) {
      const wrong = new Set(parsed.error.issues.map((issue) => issue.path[0]));
      setProblem(fields.find((field) => wrong.has(field)) ?? "unavailable");
      return;
    }
    attempt.current = { fingerprint, key };
    setProblem(null);
    setState("pending");
    try {
      const response = await fetch("/api/kpex/lead", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(parsed.data), signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
      const body = await response.json().catch(() => null) as { status?: unknown; error?: { code?: unknown } } | null;
      if (response.ok && (body?.status === "accepted" || body?.status === "duplicate")) {
        setState(body.status);
        setDraft(emptyDraft);
        attempt.current = null;
        return;
      }
      if (body?.error?.code === "INQUIRY_IDEMPOTENCY_CONFLICT") attempt.current = null;
      setState("editing");
      setProblem(response.status === 429 ? "limited" : "unavailable");
    } catch {
      setState("editing");
      setProblem("unavailable");
    }
  }

  const busy = state === "pending";
  const invalid = (field: KpexLeadField) => ({ "data-field": field, "aria-invalid": problem === field || undefined, "aria-describedby": problem === field ? `${id}-error` : undefined });
  const note = (...about: Problem[]) => problem && about.includes(problem) ? <p id={`${id}-error`} className={styles.error} role="alert"><FanText role="meta" className={styles.errorText}>{t.errors[problem]}</FanText></p> : null;
  const input = (field: "company" | "name" | "email" | "phone", props: { type?: string; autoComplete: string; maxLength: number }) => <label className={styles.field}>
    <FanText role="label">{t[field]}</FanText>
    <input className={styles.input} name={field} {...props} {...invalid(field)} value={draft[field]} disabled={busy} onChange={(event) => update(field, event.target.value)} />
    {note(field)}
  </label>;

  return <LeadContext.Provider value={show}>
    {children}
    <FanDialog
      open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }} title={t.title} closeLabel={t.close} responsive
      primary={done ? { label: t.done, onClick: () => setOpen(false) } : { label: t.submit, onClick: () => form.current?.requestSubmit(), loading: busy }}
    >
      {done ? <div className={styles.result} role="status">
        <FanHeading as="h3">{state === "accepted" ? t.successTitle : t.duplicateTitle}</FanHeading>
        <FanText as="p" role="body" className={styles.resultBody}>{state === "accepted" ? t.successBody : t.duplicateBody}</FanText>
      </div> : <form ref={form} className={styles.form} onSubmit={submit} noValidate>
        <fieldset className={styles.group} disabled={busy}>
          <legend><FanText role="label">{t.interest}</FanText></legend>
          <div className={styles.chips}>
            {kpexInterests.map((value, index) => <label className={styles.chip} key={value}>
              <input type="radio" name="interest" checked={draft.interest === value} onChange={() => update("interest", value)} {...(index === 0 ? invalid("interest") : {})} />
              <FanText role="label">{t.interests[value]}</FanText>
            </label>)}
          </div>
          {note("interest")}
        </fieldset>
        <div className={styles.pair}>
          {input("company", { autoComplete: "organization", maxLength: 120 })}
          {input("name", { autoComplete: "name", maxLength: 80 })}
        </div>
        <div className={styles.pair}>
          {input("email", { type: "email", autoComplete: "email", maxLength: 254 })}
          {input("phone", { type: "tel", autoComplete: "tel", maxLength: 40 })}
        </div>
        <fieldset className={styles.group} disabled={busy}>
          <legend><FanText role="label">{t.categories}</FanText></legend>
          <div className={styles.chips}>
            {kpexCategoryKeys.map((value, index) => <label className={styles.chip} key={value}>
              <input type="checkbox" name="categories" checked={draft.categories.includes(value)} onChange={(event) => update("categories", event.target.checked ? [...draft.categories, value] : draft.categories.filter((item) => item !== value))} />
              <FanText role="label">{copy.categories.items[index]}</FanText>
            </label>)}
          </div>
        </fieldset>
        <label className={styles.field}>
          <FanText role="label">{t.message}</FanText>
          <textarea className={styles.textarea} name="message" maxLength={3000} value={draft.message} disabled={busy} onChange={(event) => update("message", event.target.value)} />
        </label>
        <label className={styles.consent}>
          <input type="checkbox" name="consent" checked={draft.consent} disabled={busy} onChange={(event) => update("consent", event.target.checked)} {...invalid("consent")} />
          <FanText role="meta">{t.consent}</FanText>
        </label>
        {note("consent", "limited", "unavailable")}
      </form>}
    </FanDialog>
  </LeadContext.Provider>;
}
