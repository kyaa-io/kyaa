"use client";

import dynamic from "next/dynamic";
import { Component, Suspense, use, type ComponentType, type ReactNode } from "react";
import type { AppLocale } from "../i18n/locales";
import type { TranslationLocale } from "../i18n/messages";
import { loadLocalePack } from "../i18n/pack-loader";
import { isPackReady, packLocale } from "../i18n/pack-registry";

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

/** The preload only helps the first fetch; if its script cannot be fetched, PackGate's own load takes over and the page stays usable. */
class PreloadFailureGuard extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  render() { return this.state.failed ? null : this.props.children; }
}

function PackPreload({ locale }: { locale: AppLocale }) {
  const needed = packLocale(locale);
  if (needed === null) return null;
  const Preload = packPreloads[needed];
  return <Preload />;
}

function PackGate({ locale, children }: { locale: AppLocale; children: ReactNode }) {
  if (!isPackReady(locale)) use(loadLocalePack(locale));
  return children;
}

/**
 * Keeps the server-rendered page on screen, without hydrating it, until the text of the page's language has
 * arrived (ko and en need nothing). The locale is the one the server rendered with, so a navigation that
 * changes language waits here too and the old page stays until the new text is loaded.
 */
export function LocalePackBoundary({ locale, children }: { locale: AppLocale; children: ReactNode }) {
  // ko and en need no pack, so the page is not put inside a Suspense boundary: a page that is not found inside one is sent as
  // 200 after the first bytes, and search engines would read every wrong address as a real page.
  if (packLocale(locale) === null) return <>{children}</>;
  return (
    <>
      <PreloadFailureGuard><Suspense fallback={null}><PackPreload locale={locale} /></Suspense></PreloadFailureGuard>
      <Suspense fallback={null}><PackGate locale={locale}>{children}</PackGate></Suspense>
    </>
  );
}
