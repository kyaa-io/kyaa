"use client";
import { useEffect, useId, useRef, useState } from "react";
import { Check, Stamp, X } from "lucide-react";
import { Dialog } from "@/components/ui/overlay/accessible-overlay";
import { FanAction } from "@/components/fan-ui/fan-action";
import { GroupRequestError, useGroupRequest } from "@/features/groups/ui/use-group-resource";
import { walletCopy } from "@/features/group-wallet/ui/copy";
import walletStyles from "@/features/group-wallet/ui/wallet.module.css";
import { messages as closeMessages } from "@/i18n/catalogs/features__benefit__ui__benefit-screen";
import { translate } from "@/i18n/messages";
import { EarnBadge } from "./earn-badge";
import { checkinDayPoints, checkinNumbers, parseAttendanceResult } from "../domain/dukjil-ui";
import { attendanceTitleKind, attendanceWeek } from "../domain/attendance-week";
import type { AppLocale } from "@/i18n/locales";
import { dukjilMileageText, dukjilText } from "./dukjil-copy";
import { useMileageDisplay } from "@/i18n/mileage-display";
import { useDukjil } from "./dukjil-provider";
import { preloadStampPress } from "./stamp-press";
import { AttendanceWeekCard, attendanceHeading } from "./attendance-week";
import { attendedBefore } from "./attendance-memory";
import { celebrateStamp } from "./stamp-slam";
import styles from "./dukjil.module.css";
import inkStyles from "@/components/fan-ui/fan-ink.module.css";
import { sendGa4Event } from "@/features/analytics/client/ga4-client";

type Failure = "none" | "failed" | "cap" | "inactive" | "passport";

/** Per-creator attendance (plan §4.3). Numbers come from the catalog row `checkin`; the server result decides what is shown as done. */
/** The title names the page the dialog was opened for; without a name it is generic, never another creator's. */
const dialogTitle = (locale: AppLocale, pageName: string | undefined) =>
  pageName ? dukjilText(locale, "dukjilPageTitle", [pageName]) : locale === "ko" ? walletCopy(locale).attendance : dukjilText(locale, "dukjilTitle");

export function CreatorAttendanceDialog({ open, onClose, reviewHref, pageName }: { open: boolean; onClose: () => void; reviewHref: string; pageName?: string }) {
  const state = useDukjil();
  const mileage = useMileageDisplay();
  const text = mileage ? dukjilMileageText : dukjilText;
  const auth = useGroupRequest();
  const titleId = useId();
  const requestKey = useRef<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>("none");
  const [pressed, setPressed] = useState(false);
  const [seenBefore, setSeenBefore] = useState(false);
  const ownerKey = state?.ownerKey, stateSlug = state?.slug;
  useEffect(() => { if (open) preloadStampPress(); }, [open]);
  useEffect(() => { if (open && ownerKey && stateSlug) setSeenBefore(attendedBefore(ownerKey, stateSlug)); }, [open, ownerKey, stateSlug]);
  if (!state || state.status !== "on" || !state.slug) return null;
  const { locale, catalog, attendance, hasPassport } = state;
  const slug = state.slug ?? "";
  const numbers = checkinNumbers(catalog);
  const { points, bonus } = numbers;
  const checkedIn = attendance?.attendedToday ?? false;
  const streak = attendance?.streak ?? 0;
  const week = attendanceWeek({ streak, checkedIn, nextBonusIn: attendance?.nextBonusIn ?? null, numbers });
  const bonusToday = week.bonusToday;
  // 내일 줄이 보이면 같은 금액을 말하는 표의 줄(평일=매일 출석, 보너스 날=보너스)은 겹쳐 쓰지 않는다. undefined 는 내일 줄이 없는 상태다.
  const tomorrowBonus = week.tomorrow?.points === undefined ? undefined : week.tomorrow.bonus;
  const noPassport = hasPassport === false || failure === "passport";
  const returnTo = `/${slug}?locale=${locale}`;
  const close = locale === "ko" ? "닫기" : translate(locale, closeMessages.m05a1db569ca0, "Close");

  async function claim() {
    setBusy(true);
    setFailure("none");
    requestKey.current ??= crypto.randomUUID();
    try {
      const result = parseAttendanceResult(await auth.request(`/api/me/attendance/${encodeURIComponent(slug)}`, { method: "POST", body: JSON.stringify({ requestKey: requestKey.current }) }, "json", false));
      requestKey.current = null;
      if (!result.replayed) sendGa4Event("daily_checkin");
      setPressed(true);
      // D3: a stamp the server just issued lands over the whole screen (not on a replay); the dialog then shows it still.
      if (result.stampId && !result.replayed) void celebrateStamp({ locale, points: result.points, stamps: 1 });
      state!.setAttendance({ attendedToday: true, streak: result.streak, nextBonusIn: null, result });
      state!.refresh();
    } catch (error) {
      if (error instanceof GroupRequestError) {
        if (error.code === "PASSPORT_REQUIRED") setFailure("passport");
        else if (error.code === "DUKJIL_DAILY_LIMIT") setFailure("cap");
        else if (error.code === "POLICY_INACTIVE") setFailure("inactive");
        else setFailure("failed");
      } else setFailure("failed");
    } finally {
      setBusy(false);
    }
  }

  const heading = attendanceHeading(locale, attendanceTitleKind(streak, checkedIn, seenBefore), streak);
  const notice = failure === "cap" ? "dukjilCapReached" : failure === "inactive" ? "dukjilInactive" : failure === "failed" ? "dukjilFailed" : state.todayFailure ? "dukjilLoadError" : null;
  const earned = attendance?.result;
  const pending = !state.attendanceKnown && !state.todayFailure;

  return (
    <Dialog open={open} onClose={onClose} labelledBy={titleId} backdropClassName={walletStyles.supportBackdrop} contentClassName={`${walletStyles.supportDialog} ${walletStyles.attendanceDialog}`}>
      <header className={walletStyles.supportDialogHeader}><h2 id={titleId}>{dialogTitle(locale, pageName)}</h2><FanAction variant="text" ariaLabel={close} leadingIcon={<X />} onClick={onClose} /></header>
      {!state.authenticated ? (
        <FanAction variant="primary" href={`/login?locale=${locale}&returnTo=${encodeURIComponent(returnTo)}`}>{walletCopy(locale).login}</FanAction>
      ) : (
        <section className={`${styles.checkin} ${inkStyles.palette}`}>
          <AttendanceWeekCard locale={locale} heading={heading} stamped={pressed || checkedIn} filled={week.filled} cells={week.cells} tomorrow={week.tomorrow}>
            {points !== undefined && (
              <dl className={styles.checkinRewards}>
                {tomorrowBonus !== false && <div><dt>{dukjilText(locale, "checkinRewardDaily")}</dt><dd><EarnBadge variant="inline" locale={locale} points={points} slot /></dd></div>}
                {numbers.every !== undefined && Boolean(bonus) && tomorrowBonus !== true && <div><dt>{dukjilText(locale, "checkinRewardBonus", [numbers.every])}</dt><dd><EarnBadge variant="inline" locale={locale} points={checkinDayPoints(numbers, numbers.every)} slot /></dd></div>}
              </dl>
            )}
          </AttendanceWeekCard>
          {notice && <div className={styles.state} role="alert"><span>{text(locale, notice)}</span>{(notice === "dukjilFailed" || notice === "dukjilLoadError") && <FanAction onClick={notice === "dukjilFailed" ? () => void claim() : state.refresh}>{notice === "dukjilFailed" ? dukjilText(locale, "dukjilCheckInShort") : walletCopy(locale).retry}</FanAction>}</div>}
          {checkedIn ? (
            <p className={styles.checkinDone} role="status">
              <Check size={20} aria-hidden="true" />
              <span>{dukjilText(locale, "dukjilDone")}</span>
              {earned && <EarnBadge variant="inline" locale={locale} points={earned.points} slot />}
            </p>
          ) : noPassport ? (
            <FanAction className={styles.checkinAction} variant="primary" href={reviewHref}>{dukjilText(locale, "dukjilStart")}</FanAction>
          ) : (
            <FanAction className={styles.checkinAction} variant="primary" trailingIcon={<Stamp />} loading={busy || pending} disabled={busy || pending || failure === "cap" || failure === "inactive"} onClick={() => void claim()}>
              {points === undefined ? dukjilText(locale, "dukjilCheckInShort") : text(locale, "dukjilClaim", [(points + (bonusToday ? bonus ?? 0 : 0)).toLocaleString(locale)])}
            </FanAction>
          )}
        </section>
      )}
    </Dialog>
  );
}
