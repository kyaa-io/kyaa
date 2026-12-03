import type { CSSProperties } from "react";
import styles from "./fan-value-bar.module.css";

export function FanValueBar({ value, max = 100, label, highlighted, colors }: {
  value: number;
  max?: number;
  label?: string;
  highlighted?: boolean;
  colors?: { fill: string; track: string };
}) {
  const filled = Math.min(Math.max(value, 0), max);
  return <span
    className={styles.bar}
    role={label ? "progressbar" : undefined}
    aria-hidden={label ? undefined : true}
    aria-label={label}
    aria-valuemin={label ? 0 : undefined}
    aria-valuenow={label ? filled : undefined}
    aria-valuemax={label ? max : undefined}
    data-highlighted={highlighted || undefined}
    style={colors ? { "--value-bar-fill": colors.fill, "--value-bar-track": colors.track } as CSSProperties : undefined}
  >
    <span style={{ width: `${max > 0 ? filled / max * 100 : 0}%` }} />
  </span>;
}
