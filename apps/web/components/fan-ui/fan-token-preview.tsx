import type { CSSProperties, ReactNode } from "react";
import styles from "./fan-token-preview.module.css";

export type FanTokenPreviewKind = "color" | "space" | "radius" | "shadow" | "font-size" | "font-weight";

/** A token drawn as its value: a swatch, a bar, a corner, a shadow or sample text. Only the design system page (/admin/design) uses it. */
export function FanTokenPreview({ name, kind, children }: Readonly<{ name: `--${string}`; kind: FanTokenPreviewKind; children?: ReactNode }>) {
  return <span className={styles[kind]} style={{ "--preview": `var(${name})` } as CSSProperties} data-token-preview={kind} aria-hidden="true">{children}</span>;
}
