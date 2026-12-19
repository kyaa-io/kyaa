"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { parsePhoneNumberFromString } from "libphonenumber-js";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanSurface } from "@/components/fan-ui/fan-surface";
import { FanText } from "@/components/fan-ui/fan-text";
import { FanIcon } from "@/components/fan-ui/fan-icon";
import { Check } from "@/components/fan-ui/fan-icons";
import { SPONSOR_AMOUNT_MAX, type VolunteerFormState } from "../domain";
import { volunteerCopy, type VolunteerLocale } from "../copy";
import styles from "./wave-volunteer.module.css";

type Field = "name" | "phone" | "email" | "affiliation" | "sponsorIntent" | "sponsorAmount" | "consent";
type Copy = (typeof volunteerCopy)[VolunteerLocale];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/u;

/** The amount box shows thousands separators while typing; only the digits count. Empty text is no amount. */
export function parseSponsorAmount(text: string): number | null {
  const digits = text.replace(/[^0-9]/gu, "");
  return digits ? Number(digits) : null;
}
function formatSponsorAmount(text: string): string {
  const digits = text.replace(/[^0-9]/gu, "").replace(/^0+/u, "").slice(0, String(SPONSOR_AMOUNT_MAX).length);
  return digits ? Number(digits).toLocaleString("en-US") : "";
}

/** Checks the fields the same way the server does. Returns the first message per field. */
export function validateVolunteerForm(data: FormData, t: Copy): Partial<Record<Field, string>> {
  const errors: Partial<Record<Field, string>> = {};
  const text = (name: Field) => String(data.get(name) ?? "").trim();
  if (!text("name")) errors.name = t.required;
  const phone = text("phone");
  if (!phone) errors.phone = t.required;
  else if (!/^\+?[0-9 ()-]+$/u.test(phone) || !parsePhoneNumberFromString(phone, "KR")?.isValid()) errors.phone = t.phoneError;
  const email = text("email");
  if (!email) errors.email = t.required;
  else if (email.length > 254 || !EMAIL.test(email)) errors.email = t.emailError;
  if (!text("affiliation")) errors.affiliation = t.required;
  if (!["yes", "no"].includes(text("sponsorIntent"))) errors.sponsorIntent = t.choose;
  else if (text("sponsorIntent") === "yes") {
    const amount = parseSponsorAmount(text("sponsorAmount"));
    if (amount === null) errors.sponsorAmount = t.required;
    else if (amount < 1 || amount > SPONSOR_AMOUNT_MAX) errors.sponsorAmount = t.amountError;
  }
  if (data.get("consent") !== "on") errors.consent = t.consentError;
  return errors;
}

export function VolunteerForm({ locale, state }: { locale: VolunteerLocale; state: VolunteerFormState }) {
  const t = volunteerCopy[locale], id = useId();
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [failure, setFailure] = useState("");
  const [pending, setPending] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [intent, setIntent] = useState<"yes" | "no" | "">("");
  const [amount, setAmount] = useState("");
  const submission = useRef<{ key: string; payload: string } | null>(null);
  const doneRef = useRef<HTMLDivElement>(null);
  useEffect(() => { if (accepted) doneRef.current?.focus(); }, [accepted]);

  const heading = <FanHeading as="h2" id={`${id}-heading`}>{t.form}</FanHeading>;
  if (state !== "open") return <section className={styles.form} aria-labelledby={`${id}-heading`} data-volunteer-form={state}>
    {heading}<FanSurface as="div" className={styles.formState}><FanText role="item" as="p">{state === "soon" ? t.soon : t.closed}</FanText></FanSurface>
  </section>;
  if (accepted) return <section className={styles.form} aria-labelledby={`${id}-done`} data-volunteer-form="accepted">
    <div ref={doneRef} tabIndex={-1} role="status" className={styles.done}><FanSurface as="div" className={styles.formState}>
      <FanIcon icon={Check} size={24} className={styles.doneMark} />
      <FanHeading as="h2" id={`${id}-done`}>{t.success}</FanHeading>
      <FanText role="body" as="p">{t.successBody}</FanText>
    </FanSurface></div>
  </section>;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget, data = new FormData(form);
    const found = validateVolunteerForm(data, t);
    setErrors(found); setFailure("");
    const first = Object.keys(found)[0];
    if (first) { form.querySelector<HTMLElement>(`[name="${first}"]`)?.focus(); return; }
    const values = {
      locale, name: String(data.get("name")).trim(), phone: String(data.get("phone")).trim(), email: String(data.get("email")).trim(),
      affiliation: String(data.get("affiliation")).trim(), sponsorIntent: data.get("sponsorIntent") === "yes", sponsorAmount: data.get("sponsorIntent") === "yes" ? parseSponsorAmount(String(data.get("sponsorAmount"))) : null, consent: true as const,
    };
    const payload = JSON.stringify(values);
    if (submission.current?.payload !== payload) submission.current = { key: crypto.randomUUID(), payload };
    setPending(true);
    try {
      const response = await fetch("/api/kyaa-wave/volunteer", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...values, idempotencyKey: submission.current.key }), signal: AbortSignal.timeout(15_000),
      });
      const result = await response.json().catch(() => null) as { status?: string; error?: { code?: string } } | null;
      if (!response.ok || result?.status !== "accepted") {
        const code = result?.error?.code;
        setFailure(code === "VOLUNTEER_CLOSED" ? t.closed : code === "VOLUNTEER_NOT_OPEN" ? t.soon : code === "VOLUNTEER_RATE_LIMITED" ? t.rateLimited : code === "VOLUNTEER_INVALID" ? t.invalid : t.unavailable);
        return;
      }
      submission.current = null;
      setAccepted(true);
    } catch { setFailure(t.unavailable); }
    finally { setPending(false); }
  }

  const described = (name: Field) => errors[name] ? `${id}-${name}-error` : undefined;
  const error = (name: Field) => errors[name] && <FanText role="meta" as="p" id={`${id}-${name}-error`} className={styles.fieldError}>{errors[name]}</FanText>;
  const row = (name: "name" | "phone" | "email" | "affiliation", options: { type?: "tel" | "email"; autoComplete: string; maxLength: number }) => <div className={styles.row}>
    <label className={styles.rowLabel} htmlFor={`${id}-${name}`}><FanText role="label">{t[name]}</FanText></label>
    <div className={styles.rowField}>
      <input id={`${id}-${name}`} name={name} className={styles.rowInput} type={options.type ?? "text"} inputMode={options.type === "tel" ? "tel" : undefined} autoComplete={options.autoComplete} maxLength={options.maxLength} required aria-invalid={errors[name] ? true : undefined} aria-describedby={described(name)} />
      {error(name)}
    </div>
  </div>;

  return <section className={styles.form} aria-labelledby={`${id}-heading`} data-volunteer-form="open">
    {heading}
    <form onSubmit={submit} noValidate aria-busy={pending} className={styles.formBody}>
      <fieldset disabled={pending} className={styles.fieldset}>
        <legend className={styles.srOnly}>{t.form}</legend>
        <FanSurface as="div" appearance="list" className={styles.rows}>
          {row("name", { autoComplete: "name", maxLength: 80 })}
          {row("phone", { type: "tel", autoComplete: "tel", maxLength: 32 })}
          {row("email", { type: "email", autoComplete: "email", maxLength: 254 })}
          {row("affiliation", { autoComplete: "organization", maxLength: 120 })}
          <div className={styles.row} role="radiogroup" aria-labelledby={`${id}-sponsor`} aria-describedby={described("sponsorIntent")} aria-invalid={errors.sponsorIntent ? true : undefined}>
            <span className={styles.rowLabel} id={`${id}-sponsor`}><FanText role="label">{t.sponsor}</FanText></span>
            <div className={styles.rowField}>
              <div className={styles.choices}>
                {(["yes", "no"] as const).map(value => <label key={value} className={styles.choice}><input type="radio" name="sponsorIntent" value={value} checked={intent === value} onChange={() => { setIntent(value); if (value === "no") { setAmount(""); setErrors(({ sponsorAmount: _dropped, ...rest }) => rest); } }} /><FanText role="body">{t[value]}</FanText></label>)}
              </div>
              {error("sponsorIntent")}
            </div>
          </div>
          {intent === "yes" && <div className={styles.row}>
            <label className={styles.rowLabel} htmlFor={`${id}-sponsorAmount`}><FanText role="label">{t.sponsorAmount}</FanText></label>
            <div className={styles.rowField}>
              <div className={styles.amount}>
                <input id={`${id}-sponsorAmount`} name="sponsorAmount" className={`${styles.rowInput} ${styles.amountInput}`} type="text" inputMode="numeric" autoComplete="off" value={amount} onChange={event => setAmount(formatSponsorAmount(event.target.value))} aria-invalid={errors.sponsorAmount ? true : undefined} aria-describedby={described("sponsorAmount")} />
                <FanText role="body" as="span">{t.won}</FanText>
              </div>
              {error("sponsorAmount")}
            </div>
          </div>}
        </FanSurface>
        <div className={styles.consent}>
          <label className={styles.consentLabel}><input type="checkbox" name="consent" aria-invalid={errors.consent ? true : undefined} aria-describedby={described("consent")} /><FanText role="body">{t.consent}</FanText></label>
          {error("consent")}
          <details className={styles.privacy}>
            <summary><FanText role="meta">{t.privacy}</FanText></summary>
            <ul>{t.privacyItems.map(item => <li key={item} data-row="privacy"><FanText role="meta">{item}</FanText></li>)}</ul>
          </details>
        </div>
      </fieldset>
      {failure && <div role="alert" className={styles.failure}><FanText role="body" as="p">{failure}</FanText></div>}
      <FanAction type="submit" variant="primary" fullWidth className={styles.submit} disabled={pending} ariaBusy={pending}>{pending ? t.submitting : t.submit}</FanAction>
    </form>
  </section>;
}
