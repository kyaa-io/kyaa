"use client";
import { MileageText } from "@/components/fan-ui/mileage-amount";
import { ReadingText, useReadingCopy } from "@/features/chemi/i18n/reading-ui";
import { FanAction } from "@/components/fan-ui/fan-action";
import styles from "./result.module.css";

/** Not enough points: an enabled checkout offers the test top-up first, every environment offers attendance. */
export function DateShortage({
  shortBy,
  topupHref,
  locale,
  busy,
  onCancel,
}: {
  shortBy: number;
  topupHref?: string;
  locale: string;
  busy: boolean;
  onCancel: () => void;
}) {
  const text = useReadingCopy();
  return (
    <>
      <p><MileageText template={text("pointsShort")} locale={locale} amounts={{ points: { value: shortBy } }} /></p>
      <div className={styles.purchaseActions}>
        {topupHref && (
          <FanAction
            variant="primary"
            size="lg"
            href={topupHref}
          >
            <ReadingText id="testTopup" />
          </FanAction>
        )}
        <FanAction href={`/my/wallet?view=attendance&locale=${locale}`}>
          <ReadingText id="attend" />
        </FanAction>
        <FanAction variant="text" disabled={busy} onClick={onCancel}>
          <ReadingText id="cancel" />
        </FanAction>
      </div>
    </>
  );
}
