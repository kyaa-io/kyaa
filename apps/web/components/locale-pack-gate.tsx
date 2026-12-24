"use client";

import dynamic from "next/dynamic";
import { use, type ComponentType, type ReactNode } from "react";
import type { AppLocale } from "../i18n/locales";
import { isPackReady, packLocale } from "../i18n/pack-registry";
import type { TranslationLocale } from "../i18n/messages";

const packLoaders: Record<TranslationLocale, () => Promise<unknown>> = {
  ja: () => import("../i18n/packs/ja"),
  "zh-Hans": () => import("../i18n/packs/zh-Hans"),
  "zh-Hant": () => import("../i18n/packs/zh-Hant"),
  es: () => import("../i18n/packs/es"),
  id: () => import("../i18n/packs/id"),
  vi: () => import("../i18n/packs/vi"),
  th: () => import("../i18n/packs/th"),
  pt: () => import("../i18n/packs/pt"),
  fr: () => import("../i18n/packs/fr"),
  ru: () => import("../i18n/packs/ru"),
};

/** Renders nothing. Rendering it on the server makes Next list the pack's script in the first HTML, so the browser fetches it with the page. */
const packPreloads: Record<TranslationLocale, ComponentType> = {
  ja: dynamic(() => import("../i18n/packs/ja")),
  "zh-Hans": dynamic(() => import("../i18n/packs/zh-Hans")),
  "zh-Hant": dynamic(() => import("../i18n/packs/zh-Hant")),
  es: dynamic(() => import("../i18n/packs/es")),
  id: dynamic(() => import("../i18n/packs/id")),
  vi: dynamic(() => import("../i18n/packs/vi")),
  th: dynamic(() => import("../i18n/packs/th")),
  pt: dynamic(() => import("../i18n/packs/pt")),
  fr: dynamic(() => import("../i18n/packs/fr")),
  ru: dynamic(() => import("../i18n/packs/ru")),
};

const pending = new Map<TranslationLocale, Promise<unknown>>();

/** Loads the pack of a language once; the module registers its text when it runs. */
export function loadLocalePack(locale: AppLocale): Promise<unknown> {
  const needed = packLocale(locale);
  if (needed === null || isPackReady(locale)) return Promise.resolve();
  let promise = pending.get(needed);
  // A pack that cannot be fetched leaves the page in English (see translate) rather than an error page; the next switch tries again.
  if (!promise) pending.set(needed, promise = packLoaders[needed]().catch(() => { pending.delete(needed); }));
  return promise;
}

export function LocalePackPreload({ locale }: { locale: AppLocale }) {
  const needed = packLocale(locale);
  if (needed === null) return null;
  const Preload = packPreloads[needed];
  return <Preload />;
}

/** Keeps the server-rendered page on screen, without hydrating it, until the language's text has arrived. */
export function LocalePackGate({ locale, children }: { locale: AppLocale; children: ReactNode }) {
  if (!isPackReady(locale)) use(loadLocalePack(locale));
  return children;
}
