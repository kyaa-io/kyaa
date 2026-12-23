"use client";

import { useCallback, useEffect, useState } from "react";
import { useAdminSession } from "@/components/admin/use-admin-session";
import { AdminAccessState } from "@/components/admin/admin-access-state";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanHeading } from "@/components/fan-ui/fan-heading";
import { FanText } from "@/components/fan-ui/fan-text";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { popupStampAdminSchema, popupStampPath, type PopupStampAdmin } from "@/features/popup-stamp/domain/popup-stamp";
import styles from "./popup-stamp-manager.module.css";

const managerCopy = {
  ko: {
    title: "팝업 스탬프 투어", loadFailed: "불러오지 못했습니다.", confirm: "추첨은 한 번만 합니다. 지금 추첨할까요?", drawn: "추첨했습니다.",
    notEnded: "팝업이 끝난 뒤에 추첨할 수 있습니다.", drawFailed: "추첨하지 못했습니다.",
    summary: (people: number, entries: number, announce: string) => `출석 참여 ${people}명 · 5곳 완료(응모) ${entries}명 · 발표 ${announce}`,
    booths: "부스 코드", checkins: (count: number) => `출석 ${count}명`, download: "PNG 내려받기", draw: "추첨", drawAction: "추첨하기",
    prize: "경품", member: "회원", email: "이메일",
  },
  en: {
    title: "Pop-up stamp tour", loadFailed: "Couldn’t load.", confirm: "The draw runs once. Draw now?", drawn: "Drawn.",
    notEnded: "The draw opens after the pop-up ends.", drawFailed: "Couldn’t draw.",
    summary: (people: number, entries: number, announce: string) => `${people} checked in · ${entries} entered (all booths) · announce ${announce}`,
    booths: "Booth codes", checkins: (count: number) => `${count} check-ins`, download: "Download PNG", draw: "Draw", drawAction: "Run the draw",
    prize: "Prize", member: "Member", email: "Email",
  },
} as const;

/** Booth codes and their QR (print PNG), participation counts, the draw after the tour ends, and the winners' account emails. */
export function PopupStampManager({ slug, locale }: { slug: string; locale: "ko" | "en" }) {
  const t = managerCopy[locale];
  const session = useAdminSession();
  const { getPrivyAccessToken, getAccessToken } = useByUsAuth();
  const token = getPrivyAccessToken ?? getAccessToken;
  const [data, setData] = useState<PopupStampAdmin | null>(null);
  const [qr, setQr] = useState<Record<number, string>>({});
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const endpoint = `/api/events/popup/${slug}/admin`;

  const call = useCallback(async (init?: RequestInit) => {
    const response = await fetch(endpoint, { ...init, headers: { Authorization: `Bearer ${await token()}`, "Content-Type": "application/json" } });
    if (!response.ok) throw Error(String(response.status));
    return popupStampAdminSchema.parse(await response.json());
  }, [endpoint, token]);

  useEffect(() => {
    if (session.status !== "authorized") return;
    let active = true;
    void call().then(value => { if (active) setData(value); }).catch(() => { if (active) setMessage(t.loadFailed); });
    return () => { active = false; };
  }, [call, session.status, t.loadFailed]);

  useEffect(() => {
    if (!data) return;
    let active = true;
    void import("qrcode").then(async ({ toDataURL }) => {
      const entries = await Promise.all(data.booths.map(async booth => [booth.position, await toDataURL(`${location.origin}${popupStampPath(data.slug)}?code=${booth.code}`, { width: 1024, margin: 4, errorCorrectionLevel: "M" })] as const));
      if (active) setQr(Object.fromEntries(entries));
    });
    return () => { active = false; };
  }, [data]);

  if (session.status !== "authorized") return <AdminAccessState status={session.status} locale={locale} />;
  async function draw() {
    if (!window.confirm(t.confirm)) return;
    setBusy(true);
    try { setData(await call({ method: "POST", body: JSON.stringify({ action: "draw" }) })); setMessage(t.drawn); }
    catch (error) { setMessage(error instanceof Error && error.message === "409" ? t.notEnded : t.drawFailed); }
    finally { setBusy(false); }
  }
  const ended = data ? openedAt >= Date.parse(data.endsAt) : false;
  return <main className={styles.page}>
    <FanHeading as="h1">{data?.title ?? t.title}</FanHeading>
    {data && <>
      <FanText role="meta" as="p">{t.summary(data.participants, data.entries, data.announceOn)}</FanText>
      <section className={styles.booths} aria-label={t.booths}>
        {data.booths.map(booth => <figure key={booth.position} className={styles.booth}>
          {qr[booth.position] && <img src={qr[booth.position]} alt={`${booth.brandName} QR`} width={160} height={160} />}
          <figcaption>
            <FanText role="item">{booth.brandName}</FanText>
            <FanText role="label" className={styles.code}>{booth.code}</FanText>
            <FanText role="meta">{t.checkins(booth.checkins)}</FanText>
            {qr[booth.position] && <a href={qr[booth.position]} download={`${data.slug}-${booth.position}-${booth.brandName.replace(/\W+/g, "-").toLowerCase()}.png`}>{t.download}</a>}
          </figcaption>
        </figure>)}
      </section>
      <section className={styles.draw} aria-label={t.draw}>
        <FanHeading>{t.draw}</FanHeading>
        {data.winners.length === 0
          ? <FanAction variant="primary" disabled={!ended || busy} loading={busy} onClick={() => void draw()}>{t.drawAction}</FanAction>
          : <table className={styles.table}>
              <thead><tr><th>{t.prize}</th><th>{t.member}</th><th>{t.email}</th></tr></thead>
              <tbody>{data.winners.map(winner => {
                const prize = data.prizes.find(item => item.position === winner.prizePosition);
                return <tr key={winner.appUserId}><td>{prize ? `${prize.brandKey} · ${prize.itemName}` : winner.prizePosition}</td><td>{winner.appUserId}</td><td>{winner.email ?? "-"}</td></tr>;
              })}</tbody>
            </table>}
      </section>
    </>}
    <p role="status">{message}</p>
  </main>;
}
