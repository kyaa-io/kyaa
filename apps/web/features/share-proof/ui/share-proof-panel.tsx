"use client";
import { untypedRouter } from "@/lib/navigation/untyped";
import { useId, useState, type FormEvent, type ReactNode } from "react";
import { EarnBadge } from "@/features/dukjil/ui/earn-badge";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { recordShareCompleted } from "@/features/analytics/client/share-event";
import Link from "../../../components/fan-ui/hover-prefetch-link";
import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanDialog } from "@/components/fan-ui/fan-dialog";
import { showFanToast } from "@/components/fan-ui/fan-toast";
import { FanSkeletonRows } from "@/components/fan-ui/fan-skeleton";
import { communityShareLinkSchema } from "@/features/community-stamps/domain/community-stamps";
import { DukjilProvider, useDukjil } from "@/features/dukjil/ui/dukjil-provider";
import { missionProgress } from "@/features/dukjil/domain/dukjil-ui";
import { GroupRequestError, useGroupRequest, useGroupResource } from "@/features/groups/ui/use-group-resource";
import { fanLoginHref } from "@/components/login-href";
import type { AppLocale } from "@/i18n/locales";
import { checkShareProofUrl, shareProofListSchema, shareProofResultSchema, type ShareProofItem } from "../domain/share-proof";
import { shareProofCopy, sharePlatformName } from "./share-proof-copy";
import gridStyles from "@/features/certification/ui/certification-grid.module.css";
import styles from "./share-proof.module.css";
import { shareTagged } from "@/features/analytics/domain/share-tag";

const parseList = (value: unknown) => shareProofListSchema.parse(value);
const statusText = (c: ReturnType<typeof shareProofCopy>, locale: AppLocale, item: ShareProofItem) => item.status === "pending" ? c.pending : item.status === "rejected" ? c.rejected : item.status === "revoked" ? c.revoked : item.points ? <EarnBadge variant="inline" locale={locale} points={item.points} /> : c.noPoints;

/** 261107-2 D12: the share mission as a proof in the 인증 list. The tile opens the proof dialog through `share=1` in the address,
 * so the 덕질 mission row and this tile land on the same place. */
export function ShareProofTile({ slug, locale }: { slug: string; locale: AppLocale }) {
  return <DukjilProvider slug={slug} locale={locale}><ShareProofTileInner slug={slug} locale={locale} /></DukjilProvider>;
}

function ShareProofTileInner({ slug, locale }: { slug: string; locale: AppLocale }) {
  const c = shareProofCopy(locale), dukjil = useDukjil();
  const pathname = usePathname() ?? "/", params = useSearchParams(), router = useRouter();
  const open = params?.get("share") === "1";
  const withShare = (on: boolean) => { const next = new URLSearchParams(params?.toString()); if (on) next.set("share", "1"); else next.delete("share"); const query = next.toString(); return `${pathname}${query ? `?${query}` : ""}`; };
  const progress = dukjil?.status === "on" ? missionProgress(dukjil.catalog, dukjil.today, "share") : null;
  const state = progress?.count !== undefined && progress.limit ? c.today(progress.count.toLocaleString(locale), progress.limit.toLocaleString(locale)) : c.start;
  const reward = progress?.points && !progress.done ? progress.points : 0;
  return <>
    <Link href={withShare(true) as Route} scroll={false} className={gridStyles.tile} data-status="available" data-share-proof-tile="">
      <img src="/images/stamps/ink-v1/share.webp" alt="" width={32} height={32} />
      <strong>{c.title}</strong>
      <span className={gridStyles.state} data-status={progress?.done ? "approved" : "available"}>{state}{reward ? <EarnBadge variant="inline" locale={locale} points={reward} /> : null}</span>
    </Link>
    {open && <ShareProofDialog slug={slug} locale={locale} onClose={() => untypedRouter(router).replace(withShare(false) as Route, { scroll: false })} />}
  </>;
}

export function ShareProofDialog({ slug, locale, onClose }: { slug: string; locale: AppLocale; onClose: () => void }) {
  const c = shareProofCopy(locale), fieldId = useId();
  const pathname = usePathname() ?? "/", params = useSearchParams(), router = useRouter();
  const { request, authenticated, ready } = useGroupRequest();
  const { getAccessToken } = useByUsAuth();
  const list = useGroupResource(authenticated ? `/api/me/share-proofs?creator=${encodeURIComponent(slug)}` : null, parseList);
  const [url, setUrl] = useState(""), [own, setOwn] = useState(false), [problem, setProblem] = useState(""), [ownProblem, setOwnProblem] = useState(false), [busy, setBusy] = useState(false), [linkBusy, setLinkBusy] = useState(false);
  async function shareLink() {
    if (linkBusy) return;
    setLinkBusy(true);
    try {
      const { token } = communityShareLinkSchema.parse(await request("/api/community-stamps/share-link", { method: "POST", body: JSON.stringify({ creator: slug }) }));
      const link = shareTagged(`${window.location.origin}/s/${token}?locale=${locale}`, "share_proof");
      if (typeof navigator.share === "function") { try { await navigator.share({ url: link }); recordShareCompleted("native", "share_proof", getAccessToken); return; } catch (error) { if ((error as { name?: string } | null)?.name === "AbortError") return; } }
      await navigator.clipboard.writeText(link);
      recordShareCompleted("copy", "share_proof", getAccessToken);
      showFanToast({ title: c.copied, tone: "success" });
    } catch { showFanToast({ title: c.linkFailed, tone: "error", action: { label: c.shareLink, onClick: () => void shareLink() } }); }
    finally { setLinkBusy(false); }
  }
  async function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy) return;
    const checked = checkShareProofUrl(url);
    if (!checked.ok) { setProblem(checked.problem === "short" ? c.short : checked.problem === "not_post" ? c.notPost : c.invalid); return; }
    if (!own) { setOwnProblem(true); return; }
    setBusy(true); setProblem(""); setOwnProblem(false);
    try {
      const result = shareProofResultSchema.parse(await request("/api/me/share-proofs", { method: "POST", body: JSON.stringify({ creator: slug, url: url.trim(), ownPost: true }) }));
      setUrl(""); setOwn(false);
      showFanToast({ title: result.replayed ? c.used : c.sent, tone: result.replayed ? "neutral" : "success" });
      list.retry();
    } catch (error) {
      const code = error instanceof GroupRequestError ? error.code : "";
      if (code === "SHARE_PROOF_OWN_POST_REQUIRED") { setOwnProblem(true); return; }
      setProblem(code === "SHARE_PROOF_URL_SHORT" ? c.short : code === "SHARE_PROOF_URL_NOT_POST" ? c.notPost : code === "SHARE_PROOF_URL_UNSUPPORTED" || code === "INVALID_REQUEST" ? c.invalid : code === "PASSPORT_REQUIRED" ? c.passport : code === "SHARE_PROOF_URL_REUSED" ? c.reused : c.failed);
    } finally { setBusy(false); }
  }
  const returnTo = `${pathname}?${params?.toString() ?? ""}`;
  // The link already pushed ?share=1. A second overlay entry would reopen the dialog on Back.
  return <FanDialog open trackHistory={false} onOpenChange={value => { if (!value) onClose(); }} responsive size="md" title={c.title} closeLabel={c.close}
    primary={!ready ? undefined : authenticated ? { label: c.submit, onClick: () => void submit(), loading: busy } : { label: c.login, onClick: () => untypedRouter(router).push(fanLoginHref(locale, returnTo) as Route) }} secondary={{ label: c.close, onClick: onClose }}>
    <div className={styles.body} data-share-proof="">
      <FanAction className={styles.postLink} variant="text" size="sm" href={`/c/${slug}/proofs?type=sns_post&locale=${locale}`}>{c.postLink}</FanAction>
      <section className={styles.step}>
        <p className={styles.stepTitle}>{c.step1}</p>
        <FanAction variant="secondary" size="sm" onClick={() => void shareLink()} loading={linkBusy} disabled={!authenticated}>{c.shareLink}</FanAction>
      </section>
      <form className={styles.step} onSubmit={event => void submit(event)} noValidate>
        <label className={styles.stepTitle} htmlFor={fieldId}>{c.step2}</label>
        <p className={styles.muted}>{c.tag}</p>
        <input id={fieldId} className={styles.input} type="url" inputMode="url" autoComplete="off" spellCheck={false} placeholder="https://" value={url}
          onChange={event => { setUrl(event.target.value); if (problem) setProblem(""); }} aria-invalid={Boolean(problem) || undefined} aria-describedby={problem ? `${fieldId}-error` : undefined} disabled={!authenticated || busy} maxLength={600} />
        {problem && <p id={`${fieldId}-error`} className={styles.error} role="alert">{problem}</p>}
        <label className={styles.check}>
          <input type="checkbox" checked={own} onChange={event => { setOwn(event.target.checked); if (event.target.checked) setOwnProblem(false); }} disabled={!authenticated || busy} required aria-invalid={ownProblem || undefined} aria-describedby={ownProblem ? `${fieldId}-own-error` : undefined} />
          <span>{c.own}</span>
        </label>
        {ownProblem && <p id={`${fieldId}-own-error`} className={styles.error} role="alert">{c.ownRequired}</p>}
      </form>
      {ready && !authenticated ? null : <section className={styles.step} aria-labelledby={`${fieldId}-mine`}>
        <p id={`${fieldId}-mine`} className={styles.stepTitle}>{c.mine}</p>
        {list.loading ? <FanSkeletonRows rows={2} variant="plain" /> : list.data?.items.length ? <ul className={styles.list}>{list.data.items.slice(0, 5).map(item => <li key={item.id}>
          <a href={item.url} target="_blank" rel="noopener noreferrer" data-outbound-tracking="off">{sharePlatformName(locale, item.platform)}</a>
          <time dateTime={item.createdAt}>{new Date(item.createdAt).toLocaleDateString(locale, { month: "2-digit", day: "2-digit" })}</time>
          <span data-status={item.status}>{statusText(c, locale, item)}</span>
        </li>)}</ul> : <p className={styles.muted}>{c.none}</p>}
      </section>}
    </div>
  </FanDialog>;
}

/** The fan's share proofs as rows of the 인증 history (same row look as the certification submissions, passed in by the panel).
 * `empty` is drawn only when neither list has a row. */
export function ShareProofHistoryRows({ slug, locale, classes, empty }: { slug: string; locale: AppLocale; classes: { row: string; copy: string; status: string }; empty: ReactNode }) {
  const c = shareProofCopy(locale), pathname = usePathname() ?? "/", params = useSearchParams();
  const { authenticated } = useGroupRequest();
  const list = useGroupResource(authenticated ? `/api/me/share-proofs?creator=${encodeURIComponent(slug)}` : null, parseList);
  const items = list.data?.items ?? [];
  if (!items.length) return <>{list.loading ? null : empty}</>;
  const next = new URLSearchParams(params?.toString()); next.set("share", "1");
  return <>{items.map(item => <Link key={item.id} href={`${pathname}?${next.toString()}` as Route} scroll={false} className={classes.row} data-share-proof-row="">
    <span className={classes.copy}><strong>{c.title}</strong><small>{sharePlatformName(locale, item.platform)}</small><small>{new Intl.DateTimeFormat(locale, { calendar: "gregory", dateStyle: "medium" }).format(new Date(item.createdAt))}</small></span>
    <span className={classes.status} data-status={item.status === "revoked" || item.status === "rejected" ? "rejected" : item.status === "pending" ? "pending" : "approved"}>{statusText(c, locale, item)}</span>
  </Link>)}</>;
}
