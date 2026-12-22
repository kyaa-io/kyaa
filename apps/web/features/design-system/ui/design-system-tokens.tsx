"use client";

import { Copy } from "../../../components/fan-ui/fan-icons";
import type { AdminLocale } from "../../../components/admin/operations-shell";
import { FanSectionHeader } from "../../../components/fan-ui/fan-heading";
import { FanIcon } from "../../../components/fan-ui/fan-icon";
import { FanIconButton } from "../../../components/fan-ui/fan-icon-button";
import { FanSurface } from "../../../components/fan-ui/fan-surface";
import { FanTag } from "../../../components/fan-ui/fan-tag";
import { FanText } from "../../../components/fan-ui/fan-text";
import { FanTokenPreview } from "../../../components/fan-ui/fan-token-preview";
import { showFanToast } from "../../../components/fan-ui/fan-toast";
import designTokens from "../../../design-tokens/generated/tokens.json";
import styles from "./design-system.module.css";

type Token = (typeof designTokens.tokens)[number];
type Kind = "color" | "space" | "type" | "radius" | "shadow" | "motion" | "role";

const copy = {
  ko: {
    sections: { color: "색", space: "간격", type: "글자", radius: "반경", shadow: "그림자", motion: "움직임·겹침", role: "부품 역할·틀" },
    deprecated: "폐기 예정", from: "이상", sample: "가나다 Aa 123", copy: "복사", copied: "복사했어요",
  },
  en: {
    sections: { color: "Color", space: "Spacing", type: "Type", radius: "Radius", shadow: "Shadow", motion: "Motion and layers", role: "Component roles and frame" },
    deprecated: "Deprecated", from: "and up", sample: "Aa 123", copy: "Copy", copied: "Copied",
  },
} as const;

const TYPE_NAME = /^--(?:fan-.*-(?:size|weight|leading|tracking)(?:-wide)?|font-.*|fan-display-(?:thin|regular|semibold|tight|snug|mono))$/;
export function kindOf(token: Pick<Token, "name" | "group">): Kind {
  if (token.group === "color") return "color";
  if (token.group === "space" || token.group === "section" || token.group === "col") return "space";
  if (token.group === "radius") return "radius";
  if (token.group === "shadow") return "shadow";
  if (token.group === "motion" || token.group === "z") return "motion";
  if (TYPE_NAME.test(token.name)) return "type";
  return "role";
}

function Preview({ token, kind, sample }: { token: Token; kind: Kind; sample: string }) {
  const name = token.name as `--${string}`;
  if (kind === "type") {
    const which = /-size(-wide)?$/.test(name) ? "font-size" : /-weight$|-(thin|regular|semibold)$/.test(name) ? "font-weight" : null;
    return which ? <FanTokenPreview name={name} kind={which}>{sample}</FanTokenPreview> : <span aria-hidden="true" />;
  }
  return kind === "motion" || kind === "role" ? <span aria-hidden="true" /> : <FanTokenPreview name={name} kind={kind} />;
}

export function DesignTokens({ locale }: { locale: AdminLocale }) {
  const t = copy[locale];
  const groups = new Map<Kind, Token[]>();
  for (const token of designTokens.tokens) {
    const kind = kindOf(token);
    groups.set(kind, [...(groups.get(kind) ?? []), token]);
  }
  const copyName = (name: string) => {
    void navigator.clipboard?.writeText(`var(${name})`).then(() => showFanToast({ title: `${t.copied} var(${name})`, tone: "success" }));
  };
  return <div className={styles.sections}>
    {(Object.keys(t.sections) as Kind[]).map((kind) => {
      const list = groups.get(kind) ?? [];
      return <section key={kind} className={styles.section} aria-labelledby={`tokens-${kind}`}>
        <FanSectionHeader id={`tokens-${kind}`} title={`${t.sections[kind]} ${list.length}`} />
        <FanSurface appearance="list" as="div">
          <ul className={styles.rows}>
            {list.map((token) => <li key={token.name} data-row className={styles.tokenRow} data-deprecated={token.deprecated ? "" : undefined}>
              <Preview token={token} kind={kind} sample={t.sample} />
              <div className={styles.tokenText}>
                <div className={styles.tokenName}>
                  <code className={styles.code}>{token.name}</code>
                  {token.deprecated ? <FanTag tone="neutral" size="sm">{t.deprecated}</FanTag> : null}
                  {token.scope ? <FanTag tone="fan" size="sm">{token.scope}</FanTag> : null}
                </div>
                <code className={styles.value}>{token.value}{token.media ? Object.entries(token.media).map(([bp, v]) => ` · ${bp} ${t.from} ${v}`).join("") : ""}</code>
                {token.deprecated ? <FanText as="p" role="meta">{token.deprecated}</FanText> : token.description ? <FanText as="p" role="meta">{token.description}</FanText> : null}
              </div>
              <FanIconButton aria-label={`${t.copy} var(${token.name})`} onClick={() => copyName(token.name)}><FanIcon icon={Copy} size={16} /></FanIconButton>
            </li>)}
          </ul>
        </FanSurface>
      </section>;
    })}
  </div>;
}
