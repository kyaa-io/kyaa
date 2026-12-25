"use client";

import { untypedRouter } from "@/lib/navigation/untyped";
import { FanLanguageButton } from "@/components/fan-ui/fan-language-button";
import { Select } from "@base-ui/react/select";
import { Check, ChevronDown, Languages } from "lucide-react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { APP_LOCALES, APP_LOCALE_NATIVE_NAMES, LANGUAGE_SELECTOR_ARIA_LABELS, isAppLocale, type AppLocale } from "../../i18n/locales";
import { withLocalePath } from "../locale-path";
import styles from "./fan-language-switch.module.css";

export function FanLanguageSwitch({
  locale,
  href,
  ariaLabel,
  taskDialog=false,
  compact=false,
}: {
  locale: AppLocale;
  /** Target before the locale is applied. Omit (header icon form only) to keep the page as it is when the language is chosen. */
  href?: string;
  ariaLabel?: string;
  taskDialog?: boolean;
  /** Header form (261107-2 U2): the language icon, plus the short code from 768px. Opens the 12-language dialog. */
  compact?: boolean;
}) {
  const router = useRouter();
  // Legacy callers describe a binary KO/EN toggle, so the language control owns its label.
  void ariaLabel;
  // Header icon form (compact) and the full-width form share one button; both open the 12-language dialog.
  if(compact||taskDialog)return <FanLanguageButton locale={locale} href={href} compact={compact} />;
  return (
    <Select.Root
      value={locale}
      onValueChange={(next) => {
        if (isAppLocale(next) && next !== locale) untypedRouter(router).push(withLocalePath(href ?? `${window.location.pathname}${window.location.search}${window.location.hash}`, next) as Route, { scroll: false });
      }}
    >
      <Select.Trigger
        className={styles.trigger}
        data-fan-language-action
        aria-label={LANGUAGE_SELECTOR_ARIA_LABELS[locale]}
        value={locale}
      >
        <Languages aria-hidden="true" />
        <Select.Value className={styles.value}>{APP_LOCALE_NATIVE_NAMES[locale]}</Select.Value>
        <Select.Icon className={styles.icon}><ChevronDown aria-hidden="true" /></Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner className={styles.positioner} sideOffset={8} align="end" alignItemWithTrigger={false}>
          <Select.Popup className={styles.popup}>
            <Select.List className={styles.list}>
              {APP_LOCALES.map((option) => (
                <Select.Item className={styles.item} key={option} value={option}>
                  <Select.ItemText>{APP_LOCALE_NATIVE_NAMES[option]}</Select.ItemText>
                  <Select.ItemIndicator className={styles.indicator}>
                    <Check aria-hidden="true" />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
