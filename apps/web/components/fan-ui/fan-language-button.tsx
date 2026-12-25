"use client";

import dynamic from "next/dynamic";
import { useState } from "react";
import { ChevronDown, Languages } from "lucide-react";
import { rememberOverlayTrigger } from "@/components/ui/overlay/focus-return";
import { APP_LOCALE_NATIVE_NAMES, LANGUAGE_SELECTOR_ARIA_LABELS, type AppLocale } from "../../i18n/locales";
import styles from "../fan-shell/fan-language-switch.module.css";

// The 12-language dialog opens only after the button is pressed, so the header does not carry its code.
const GroupLanguageDialog = dynamic(() => import("@/features/groups/ui/group-language-dialog").then(module => module.GroupLanguageDialog), { ssr: false });

/** The header icon button (compact) or the full-width task button; both open the 12-language dialog. The list form stays in fan-language-switch. */
export function FanLanguageButton({ locale, href, compact = false }: { locale: AppLocale; href?: string; compact?: boolean }) {
  const [open, setOpen] = useState(false);
  return <><button type='button' className={compact?styles.compact:styles.trigger} data-fan-language-action={compact?undefined:true} data-language-switch={compact?true:undefined} aria-label={LANGUAGE_SELECTOR_ARIA_LABELS[locale]} aria-haspopup='dialog' aria-expanded={open} onClick={event=>{rememberOverlayTrigger(event.currentTarget);setOpen(true);}}><Languages aria-hidden strokeWidth={compact?1.75:undefined}/>{compact?<span className={styles.code} aria-hidden>{locale.split('-')[0].toUpperCase()}</span>:<><span className={styles.value}>{APP_LOCALE_NATIVE_NAMES[locale]}</span><span className={styles.icon}><ChevronDown aria-hidden/></span></>}</button>{open&&<GroupLanguageDialog locale={locale} href={href??`${window.location.pathname}${window.location.search}${window.location.hash}`} onClose={()=>setOpen(false)}/>}</>;
}
