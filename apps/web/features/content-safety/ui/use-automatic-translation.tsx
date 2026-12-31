"use client";
import { useEffect, useEffectEvent, useMemo, useRef, useState, type ReactNode } from "react";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { toContentLocale, type AppLocale } from "@/i18n/locales";
import { slotTranslationSchema, translationSchema, type TargetType } from "@/features/fan-posts/domain/content";
import { useTranslationOffers } from "./translation-detector";
import { hasHangul, originalContentProps } from "@/i18n/hangul";
import { OriginalMark } from "./original-mark";
import styles from "./content.module.css";

/** `slots: "title-body"`: a board post read by a signed-in reader. `texts` are then [title, article] (an absent slot is ""), and the server answers each slot from its own cached translation. */
type Target = { targetType: TargetType; targetId: string; sourceRevision: number; slots?: "title-body" };
export type AutomaticTranslation = { observeElement: (node: HTMLElement | null) => void; eligible: boolean; showing: boolean; texts: readonly string[]; busy: boolean; error: string; toggle: () => void };
type Result = { key: string; texts?: readonly string[]; error?: string; busy?: boolean };
const completed = new Map<string, readonly string[]>();
/** Every mounted text hears about a finished translation, so one view's answer also reaches the views of the same text that are already on screen. */
const finishedListeners = new Set<(key: string, texts: readonly string[]) => void>();
/** While another request still holds these texts, a text on screen asks again after these pauses. Together they outlast the
 *  5 minutes a claim lives (`shared_translation_requests.expires_at`), so a claim whose owner failed is taken over; then it stops. */
const PENDING_RETRY_MS = [5_000, 15_000, 30_000, 60_000, 90_000, 120_000];
type Copy = { onScreen: boolean; ask: () => void };
type RequestState = {
  request?: Promise<readonly string[]>;
  pending: boolean;
  step: number;
  dueAt?: number;
  copies: Set<Copy>;
  timer?: ReturnType<typeof setTimeout>;
};
const requests = new Map<string, RequestState>();

function stateFor(key: string) {
  let state = requests.get(key);
  if (!state) {
    state = { pending: false, step: 0, copies: new Set<Copy>() };
    requests.set(key, state);
  }
  return state;
}

/** Keep the deadline and retry budget while mounted copies scroll off screen. */
function armRetry(state: RequestState) {
  clearTimeout(state.timer);
  if (state.request || state.dueAt === undefined || ![...state.copies].some(copy => copy.onScreen)) return;
  state.timer = setTimeout(() => {
    const visible = [...state.copies].find(copy => copy.onScreen);
    if (!visible) return;
    state.dueAt = undefined;
    state.step += 1;
    state.pending = false;
    visible.ask();
  }, Math.max(0, state.dueAt - Date.now()));
}

function releaseState(key: string, state: RequestState) {
  armRetry(state);
  if (!state.request && !state.copies.size) requests.delete(key);
}

/** After the display endpoint answers that it is unavailable (for example no translation key is set), automatic attempts stop for a while,
 *  also across reloads of the same tab, so one missing setting is not requested and logged as a 503 for every text on every page.
 *  A reader who presses the translate button is always tried. The original text stays on screen either way. */
const UNAVAILABLE_PAUSE_MS = 5 * 60_000;
const PAUSE_KEY = "kyaa:display-translation-unavailable-until";
let displayUnavailableUntil = 0;
function pausedUntil() {
  if (displayUnavailableUntil) return displayUnavailableUntil;
  try { displayUnavailableUntil = Number(window.sessionStorage.getItem(PAUSE_KEY)) || 0; } catch { /* Memory alone keeps the pause for this page. */ }
  return displayUnavailableUntil;
}
function pauseAutomaticTranslation() {
  displayUnavailableUntil = Date.now() + UNAVAILABLE_PAUSE_MS;
  try { window.sessionStorage.setItem(PAUSE_KEY, String(displayUnavailableUntil)); } catch { /* Memory alone keeps the pause for this page. */ }
}
export function resetTranslationUnavailableForTest() {
  displayUnavailableUntil = 0;
  try { window.sessionStorage.removeItem(PAUSE_KEY); } catch { /* Nothing to clear. */ }
}

function requestTranslation(input: { force?: boolean; personal?: boolean; authenticated: boolean; getAccessToken: () => Promise<string | null>; key: string; locale: AppLocale; texts: readonly string[]; target?: Target }) {
  const state = stateFor(input.key);
  if (state.request) return state.request;
  const cached = completed.get(input.key);
  if (cached) {
    releaseState(input.key, state);
    return Promise.resolve(cached);
  }
  const request = (async () => {
    const token = input.authenticated ? await input.getAccessToken() : null;
    if (input.authenticated && !token) throw new Error("AUTHENTICATION_REQUIRED");
    if (input.target?.slots && !input.authenticated) throw new Error("AUTHENTICATION_REQUIRED");
    const objectTarget = input.target && input.authenticated;
    if (!objectTarget && !input.force && Date.now() < pausedUntil()) throw new Error("TRANSLATION_UNAVAILABLE");
    const response = await fetch(objectTarget ? "/api/content-translations" : "/api/display-translations", {
      method: "POST", cache: "no-store", signal: AbortSignal.timeout(20_000),
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(objectTarget ? { targetType: input.target!.targetType, targetId: input.target!.targetId, targetLocale: input.locale, locale: toContentLocale(input.locale), ...(input.target!.slots ? { slots: input.target!.slots } : {}) }
        : { ...(input.texts.length === 1 ? { text: input.texts[0] } : { texts: input.texts }), targetLocale: input.locale, ...(input.personal ? { scope: "personal" } : {}) }),
    });
    const raw: unknown = await response.json();
    if (!response.ok) {
      const code = raw && typeof raw === "object" && "error" in raw && raw.error && typeof raw.error === "object" && "code" in raw.error && typeof raw.error.code === "string" ? raw.error.code : "TRANSLATION_FAILED";
      if (!objectTarget && code === "TRANSLATION_UNAVAILABLE") pauseAutomaticTranslation();
      throw new Error(code);
    }
    if (objectTarget && input.target!.slots) {
      const parsed = slotTranslationSchema.parse(raw);
      if (parsed.targetId !== input.target!.targetId || parsed.targetType !== input.target!.targetType || parsed.targetLocale !== input.locale || parsed.sourceRevision !== input.target!.sourceRevision) throw new Error("TRANSLATION_FAILED");
      // Exactly the slots that were asked for: a missing or extra slot keeps the original on screen.
      const wanted = (["title", "article"] as const).filter((_, index) => input.texts[index]?.trim());
      if (Object.keys(parsed.slots).length !== wanted.length || wanted.some(slot => parsed.slots[slot] === undefined)) throw new Error("TRANSLATION_FAILED");
      return [parsed.slots.title ?? "", parsed.slots.article ?? ""];
    }
    if (objectTarget) {
      const parsed = translationSchema.parse(raw);
      if (parsed.targetId !== input.target!.targetId || parsed.targetType !== input.target!.targetType || parsed.targetLocale !== input.locale || parsed.sourceRevision !== input.target!.sourceRevision) throw new Error("TRANSLATION_FAILED");
      return [parsed.translatedText];
    }
    if (!raw || typeof raw !== "object") throw new Error("TRANSLATION_FAILED");
    if ("pending" in raw && raw.pending === true) throw new Error("TRANSLATION_PENDING");
    const values = "translatedTexts" in raw ? raw.translatedTexts : "translatedText" in raw ? [raw.translatedText] : null;
    if (!Array.isArray(values) || values.length !== input.texts.length || values.some(text => typeof text !== "string" || !text.trim() || text.length > 100_000)) throw new Error("TRANSLATION_FAILED");
    return values as string[];
  })();
  state.request = request;
  armRetry(state);
  void request.then(texts => {
    state.request = undefined;
    state.pending = false;
    state.dueAt = undefined;
    completed.set(input.key, texts);
    if (completed.size > 200) completed.delete(completed.keys().next().value!);
    releaseState(input.key, state);
    finishedListeners.forEach(listener => listener(input.key, texts));
  }, (error: unknown) => {
    state.request = undefined;
    if (error instanceof Error && error.message === "TRANSLATION_PENDING") {
      state.pending = true;
      const delay = PENDING_RETRY_MS[state.step];
      if (delay !== undefined) state.dueAt ??= Date.now() + delay;
    } else {
      state.pending = state.dueAt !== undefined;
    }
    releaseState(input.key, state);
  });
  return request;
}

/** `personal`: text only this reader sees (their notifications, friend messages). The server keeps it out of the shared translation cache. */
export function useAutomaticTranslation({ texts, locale, target, enabled = true, personal = false }: {
  texts: readonly string[]; locale: AppLocale; target?: Target; enabled?: boolean; personal?: boolean;
}): AutomaticTranslation {
  const auth = useByUsAuth(), session = useByUsSession(), copy = contentCopy(locale);
  const identity = `${auth.authenticated}:${session.ownerId ?? auth.user?.id ?? "guest"}:${session.generation}`;
  const key = JSON.stringify([identity, locale, target ?? null, texts, personal]);
  const offers = useTranslationOffers(texts, locale);
  const eligible = offers.includes(true);
  const ready = auth.ready && (!auth.authenticated || session.ready);
  const [element, observeElement] = useState<HTMLElement | null>(null);
  const [seenFor, setSeenFor] = useState<string | null>(null);
  const [state, setState] = useState<Result>({ key });
  const [original, setOriginal] = useState<string | null>(null);
  const pressedFor = useRef<string | null>(null);
  const load = useEffectEvent(() => {
    const shared = requests.get(key);
    if (shared?.request) return shared.request;
    // The timer owns automatic retries, including when another copy first becomes visible.
    if (shared?.pending) return;
    return requestTranslation({ authenticated: auth.authenticated, getAccessToken: auth.getAccessToken, key, locale, texts, target, personal });
  });
  useEffect(() => {
    const node = element;
    if (!node || !enabled || !ready || !eligible) return;
    if (typeof IntersectionObserver === "undefined") return;
    // A failed retry stays silent like the first attempt; a successful one reaches every copy through `finishedListeners`.
    const copy: Copy = { onScreen: false, ask: () => void load()?.catch(() => {}) };
    const shared = stateFor(key);
    shared.copies.add(copy);
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) setSeenFor(key);
      copy.onScreen = !!entries.at(-1)?.isIntersecting;
      armRetry(shared);
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
      shared.copies.delete(copy);
      releaseState(key, shared);
    };
  }, [element, key, ready, eligible, enabled]);

  useEffect(() => {
    const listener = (finishedKey: string, finished: readonly string[]) => { if (finishedKey === key) setState({ key, texts: finished }); };
    finishedListeners.add(listener);
    return () => { finishedListeners.delete(listener); };
  }, [key]);

  useEffect(() => {
    if (!enabled || !ready || !eligible || seenFor !== key || pressedFor.current === key) return;
    let active = true;
    const request = load();
    if (!request) return;
    setState({ key, busy: true });
    // An automatic attempt that fails stays silent: the original text is shown and the error appears only after the reader presses the translate button.
    void request.then(result => { if (active) setState({ key, texts: result }); }, () => {
      if (active) setState(previous => previous.key === key && previous.error ? previous : { key });
    });
    return () => { active = false; };
  }, [key, ready, eligible, seenFor, enabled]);
  const retry = async () => {
    pressedFor.current = key;
    setState({ key, busy: true });
    try { const result = await requestTranslation({ force: true, authenticated: auth.authenticated, getAccessToken: auth.getAccessToken, key, locale, texts, target, personal }); setState(previous => previous.key === key ? { key, texts: result } : previous); }
    catch (error) { setState(previous => previous.key === key ? { key, error: error instanceof Error && error.message === "TRANSLATION_RATE_LIMITED" ? copy.translationLimit : copy.translationFailed } : previous); }
  };
  const result = state.key === key ? state : null;
  const showing = enabled && ready && eligible && original !== key && !!result?.texts;
  return { observeElement, eligible: enabled && ready && eligible, showing, texts: showing ? result!.texts! : texts,
    busy: !!result?.busy, error: result?.error ?? "", toggle: () => {
      if (result?.texts) setOriginal(showing ? key : null);
      else void retry();
    } };
}

export function TranslationControl({ locale, translation }: { locale: AppLocale; translation: Omit<AutomaticTranslation, "observeElement" | "texts"> }) {
  const copy = contentCopy(locale);
  return <>{translation.eligible && <button type="button" className={styles.translationButton} data-translation-control="" disabled={translation.busy} onClick={translation.toggle} aria-pressed={translation.showing}>
    {translation.busy ? copy.translating : translation.showing ? copy.original : copy.translate}
  </button>}{translation.error && <span role="alert" className={styles.error}>{translation.error}</span>}</>;
}

export function TranslatedText({ text, locale, children, className, controls = true, personal = false, as: Tag = "span" }: {
  text: string; locale: AppLocale; children?: ReactNode; className?: string; controls?: boolean | "after"; personal?: boolean; as?: "span" | "p" | "div" | "h1" | "h2" | "strong";
}) {
  const texts = useMemo(() => [text], [text]);
  const { observeElement, ...translation } = useAutomaticTranslation({ texts, locale, personal });
  // With a 번역·원문 button the text is marked as an original (or its translation); without one the caller shows its own 원문 mark.
  // Without a 번역·원문 button, a Korean original left on a screen in another language gets the 원문 mark right after it (no mark when the caller passes its own children).
  const originalWithoutButton = controls === false && children === undefined && !translation.showing && locale !== "ko" && hasHangul(text);
  const marked = controls && translation.eligible ? originalContentProps(translation.showing ? translation.texts[0]! : text, locale) : originalWithoutButton ? originalContentProps(text, locale) : {};
  const heading = <Tag ref={observeElement} className={className} lang={translation.showing ? locale : undefined} title={!controls && translation.showing ? text : undefined} {...marked} data-original-scope={controls === true && translation.eligible ? "" : undefined}>
    {translation.showing ? translation.texts[0] : children ?? text}
    {controls === true && <TranslationControl locale={locale} translation={translation} />}
  </Tag>;
  if (originalWithoutButton) return <>{heading} <OriginalMark kind="original" locale={locale} /></>;
  return controls === "after" ? <>{heading}<TranslationControl locale={locale} translation={translation} /></> : heading;
}
