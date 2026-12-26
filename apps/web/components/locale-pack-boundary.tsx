"use client";

import dynamic from "next/dynamic";
import { Component, Suspense, use, type ComponentType, type ReactNode } from "react";
import type { AppLocale } from "../i18n/locales";
import { loadLocalePack } from "../i18n/pack-loader";
import { isPackReady, packLocale, type PackLocale } from "../i18n/pack-registry";

/** Renders nothing. Rendering it on the server makes Next list the pack's script in the first HTML, so the browser fetches it with the page. */
const packPreloads: Record<PackLocale, ComponentType> = {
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
  mn: dynamic(() => import("../i18n/packs/mn")),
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
 *
 * The page is never inside a Suspense boundary of its own, for every language, for two reasons:
 * - A page that is not found inside one is sent as 200 after the first bytes (its content arrives after the first render pass),
 *   and search engines would read every wrong address as a real page. The server never waits for a pack (isPackReady), so
 *   nothing here suspends there and a missing page still fails before the first bytes.
 * - The wrapper has the same shape in every language, so a layout that the server renders again in another language
 *   does not mount the app (sign-in included) a second time.
 * In the browser, waiting for a pack suspends the root: hydration waits without a boundary and keeps the server HTML,
 * and a navigation (a transition) keeps the old page, as it does for any page whose data has not arrived.
 */
export function LocalePackBoundary({ locale, children }: { locale: AppLocale; children: ReactNode }) {
  return (
    <>
      <PreloadFailureGuard><Suspense fallback={null}><PackPreload locale={locale} /></Suspense></PreloadFailureGuard>
      <PackGate locale={locale}>{children}</PackGate>
    </>
  );
}
