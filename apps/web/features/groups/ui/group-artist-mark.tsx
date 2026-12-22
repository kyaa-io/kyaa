import type { ComponentProps } from "react";
import { FanTag } from "@/components/fan-ui/fan-tag";
import { fanUiText } from "@/components/fan-ui/fan-ui-copy";
import type { AppLocale } from "@/i18n/locales";
import { AuthorTierBadge } from "@/features/rewards/ui/author-tier-badge";
import markStyles from "./group-artist-mark.module.css";

// 크리에이터(그 페이지의 본인 연결 계정) 표시. 이름 옆에 이 표시 하나만 붙고, 등급은 붙지 않는다. 줄어들지 않으므로 긴 이름은 이름 쪽에서 줄임표로 줄인다.
export function GroupArtistMark({ locale }: { locale: AppLocale }) {
  return <FanTag tone="artist" className={markStyles.mark}><span className={markStyles.label}>{fanUiText(locale, "artistTag")}</span></FanTag>;
}

/** 이름 옆 신분 표시 하나: 크리에이터면 등급 없이 크리에이터 표시만, 아니면 등급(없으면 아무것도 없음). 익명 글은 `artist`가 거짓이라 표시가 없다. */
export function AuthorIdentityMark({ artist, locale, ...tier }: { artist?: boolean; locale: AppLocale } & Omit<ComponentProps<typeof AuthorTierBadge>, "locale">) {
  return artist ? <GroupArtistMark locale={locale} /> : <AuthorTierBadge locale={locale} {...tier} />;
}
