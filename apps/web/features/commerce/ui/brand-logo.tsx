import { FanText } from "@/components/fan-ui/fan-text";
import styles from "./commerce.module.css";

/** A brand's own logo on white, never cropped. Without one the brand's name stands in the same box. */
export function BrandLogo({ src, name, size }: { src: string | null; name: string; size: 48 | 72 | 96 }) {
  return <span className={styles.logo} data-size={size}>
    {src ? <img src={src} alt="" width={size} height={size} loading="lazy" referrerPolicy="no-referrer" /> : <FanText role="item" aria-hidden="true">{[...name][0]}</FanText>}
  </span>;
}
