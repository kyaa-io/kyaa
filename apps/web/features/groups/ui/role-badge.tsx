import type { AppLocale } from "@/i18n/locales";
import styles from "./role-badge.module.css";

/** 글·댓글·팬 목록 행의 역할 배지(피드백 I ⑤): 운영자만. 아티스트(크리에이터)는 `GroupArtistMark` 하나로 그린다. 흰 바탕 + 1px 테두리 텍스트 칩(H6). 공통 승격 후보. */
export type PageRole = "artist" | "operator";

const labels: Record<AppLocale, Record<"operator", string>> = {
  ko: { operator: "운영자" }, get mn() { return this.en; }, en: { operator: "Operator" }, ja: { operator: "運営" },
  "zh-Hans": { operator: "运营" }, "zh-Hant": { operator: "營運" }, es: { operator: "Equipo" },
  id: { operator: "Pengelola" }, vi: { operator: "Quản lý" }, th: { operator: "ผู้ดูแล" },
  pt: { operator: "Equipe" }, fr: { operator: "Équipe" }, ru: { operator: "Команда" },
};

export function pageRoleLabel(locale: AppLocale, role: "operator") {
  return (labels[locale] ?? labels.en)[role];
}

/** 행 데이터에서 역할을 정한다. 아티스트는 페이지 접속 정보가 아티스트로 알려 준 프로필만, 운영자는 소유자·운영진이다. */
export function pageRoleOf(input: { profileId: string; role?: "owner" | "manager" | "member" | null }, artistIds: ReadonlySet<string>): PageRole | null {
  if (artistIds.has(input.profileId)) return "artist";
  return input.role === "owner" || input.role === "manager" ? "operator" : null;
}

export function RoleBadge({ role, locale }: { role: "operator"; locale: AppLocale }) {
  return <span className={styles.badge} data-role-badge={role}>{pageRoleLabel(locale, role)}</span>;
}
