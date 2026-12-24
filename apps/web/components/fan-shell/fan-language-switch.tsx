"use client";

import dynamic from "next/dynamic";
import {useState} from 'react';
import {rememberOverlayTrigger} from '@/components/ui/overlay/focus-return';
import { ChevronDown, Languages } from "lucide-react";
import { APP_LOCALE_NATIVE_NAMES, LANGUAGE_SELECTOR_ARIA_LABELS, type AppLocale } from "../../i18n/locales";
import styles from "./fan-language-switch.module.css";

// The dialog opens only after the button is pressed, and the list form is drawn only where the page asks for it, so neither is part of the header's code.
const GroupLanguageDialog = dynamic(() => import("@/features/groups/ui/group-language-dialog").then(module => module.GroupLanguageDialog), { ssr: false });
const FanLanguageSelect = dynamic(() => import("../fan-ui/fan-language-select").then(module => module.FanLanguageSelect));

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
  const [open,setOpen]=useState(false);
  // Legacy callers describe a binary KO/EN toggle, so the language control owns its label.
  void ariaLabel;
  // Header icon form (compact) and the full-width form share one button; both open the 12-language dialog.
  if(compact||taskDialog)return <><button type='button' className={compact?styles.compact:styles.trigger} data-fan-language-action={compact?undefined:true} data-language-switch={compact?true:undefined} aria-label={LANGUAGE_SELECTOR_ARIA_LABELS[locale]} aria-haspopup='dialog' aria-expanded={open} onClick={event=>{rememberOverlayTrigger(event.currentTarget);setOpen(true);}}><Languages aria-hidden strokeWidth={compact?1.75:undefined}/>{compact?<span className={styles.code} aria-hidden>{locale.split('-')[0].toUpperCase()}</span>:<><span className={styles.value}>{APP_LOCALE_NATIVE_NAMES[locale]}</span><span className={styles.icon}><ChevronDown aria-hidden/></span></>}</button>{open&&<GroupLanguageDialog locale={locale} href={href??`${window.location.pathname}${window.location.search}${window.location.hash}`} onClose={()=>setOpen(false)}/>}</>;
  return <FanLanguageSelect locale={locale} href={href} />;
}
