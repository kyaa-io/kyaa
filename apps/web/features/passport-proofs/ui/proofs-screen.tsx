"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ImagePlus } from "lucide-react";

import { EarnBadge } from "@/features/dukjil/ui/earn-badge";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanLockedRows } from "@/components/fan-ui/fan-locked-value";
import { GuestLoginAction } from "@/features/my/ui/guest-login";
import { useByUsAuth } from "@/features/auth/client/cognito-auth";
import { ContentActions } from "@/features/content-safety/ui/content-actions";
import { LIVE_PURCHASE_PROOF, PROOF_NOTE_MAX, SNS_POST_PROOF, SUBMITTABLE_PROOF_TYPES, proofTypeSchema, type MyProofItem, type ProofBoardItem, type ProofType } from "@/features/passport/domain/proof-types";
import type { AppLocale } from "@/i18n/locales";
import { ProofImageMask } from "./proof-image-mask";
import { maskAndEncode, PROOF_MAX_IMAGES, type MaskRect } from "./proof-image";
import { listMyProofs, listProofBoard, listProofMissions, attemptSurvives, ProofRequestError, resubmitProof, submitProof, uploadProofImage, type ProofAttempt, type ProofFailure, type TokenGetter } from "./proof-api";
import { proofsText, type ProofsCopyKey } from "./proofs-copy";
import styles from "./proofs.module.css";

export const PROOF_TYPE_KEY: Record<ProofType, ProofsCopyKey> = {
  membership: "pfTypeMembership", purchase: "pfTypePurchase", receipt: "pfTypeReceipt", ticket: "pfTypeTicket",
  donation: "pfTypeDonation", funding: "pfTypeFunding", kyaa_payment: "pfTypeKyaaPayment", sns_post: "pfTypeSns", live_purchase: "pfTypeLive",
};
export const PROOF_STATUS_KEY: Record<MyProofItem["status"], ProofsCopyKey> = {
  pending: "pfStatusPending", in_review: "pfStatusPending", approved: "pfStatusApproved",
  changes_requested: "pfStatusChanges", rejected: "pfStatusRejected",
};
const FAILURE_KEY: Record<ProofFailure, ProofsCopyKey> = {
  limit: "pfErrLimit", pii: "pfErrPii", upload: "pfErrUpload", expired: "pfErrExpired", open: "pfErrOpen", approved: "pfErrApproved", auth: "pfLogin", generic: "pfErrGeneric",
};

type Picked = { id: string; file: File; url: string; masks: MaskRect[] };
type Resource<T> = { status: "loading" } | { status: "error"; auth?: boolean } | { status: "ready"; data: T };

/** "찐팬 n번째" title. Rendered only when the server gave a rank. */
export function JjinfanTitle({ locale, rank }: { locale: AppLocale; rank: number }) {
  return <span className={styles.fanTitle} data-jjinfan-title>{proofsText(locale, "pfFanTitle", [rank])}</span>;
}

export function ProofStatusBadge({ locale, status }: { locale: AppLocale; status: MyProofItem["status"] }) {
  return <span className={styles.status} data-status={status}>{proofsText(locale, PROOF_STATUS_KEY[status])}</span>;
}

export function ProofHistory({ locale, items, onResubmit }: { locale: AppLocale; items: MyProofItem[]; onResubmit: (item: MyProofItem) => void }) {
  if (!items.length) return <p className={styles.state}>{proofsText(locale, "pfEmpty")}</p>;
  return (
    <ul className={styles.list}>
      {items.map((item) => (
        <li key={item.submissionId} className={styles.historyRow}>
          <div className={styles.rowHead}>
            <strong className={styles.rowTitle}>{proofsText(locale, PROOF_TYPE_KEY[item.proofType])}</strong>
            <ProofStatusBadge locale={locale} status={item.status} />
          </div>
          {item.reason ? <p className={styles.reason}><span>{proofsText(locale, "pfReason")}</span> {item.reason}</p> : null}
          {item.status === "changes_requested" ? <FanAction variant="neutral" onClick={() => onResubmit(item)}>{proofsText(locale, "pfResubmit")}</FanAction> : null}
          {item.status === "rejected" ? <FanAction variant="neutral" onClick={() => document.getElementById("pf-form")?.scrollIntoView({ block: "start" })}>{proofsText(locale, "pfNewSubmit")}</FanAction> : null}
        </li>
      ))}
    </ul>
  );
}

export function ProofBoardList({ locale, items, onChanged }: { locale: AppLocale; items: ProofBoardItem[]; onChanged?: () => void }) {
  // After a block succeeds the card goes away at once (by post id, no author id); the re-fetch then drops the author's other posts.
  const [hidden, setHidden] = useState<ReadonlySet<string>>(new Set());
  const shown = items.filter((item) => !hidden.has(item.postId));
  if (!shown.length) return <p className={styles.state}>{proofsText(locale, "pfBoardEmpty")}</p>;
  return (
    <ul className={styles.list}>
      {shown.map((item) => (
        <li key={item.postId} className={styles.historyRow}>
          <div className={styles.rowHead}>
            <strong className={styles.rowTitle}>{proofsText(locale, PROOF_TYPE_KEY[item.proofType])}</strong>
            {item.jjinfanRank ? <JjinfanTitle locale={locale} rank={item.jjinfanRank} /> : null}
            <ContentActions targetType="fan_post" targetId={item.postId} locale={locale} onChanged={() => { setHidden((current) => new Set(current).add(item.postId)); onChanged?.(); }} />
          </div>
          {item.imageUrl ? (
            // eslint-disable-next-line @next/next/no-img-element -- API-streamed masked proof image
            <img className={styles.boardImage} src={item.imageUrl} alt="" loading="lazy" />
          ) : null}
          {item.awardedPoints != null ? <EarnBadge variant="inline" locale={locale} points={item.awardedPoints} /> : null}
          <p className={styles.body}>{item.body}</p>
        </li>
      ))}
    </ul>
  );
}

export function useProofResource<T>(load: () => Promise<T>, deps: unknown[]) {
  const [state, setState] = useState<Resource<T>>({ status: "loading" });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let live = true;
    setState({ status: "loading" });
    load().then((data) => live && setState({ status: "ready", data }), (error) => live && setState({ status: "error", auth: error instanceof ProofRequestError && error.kind === "auth" }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { state, retry: () => setTick((value) => value + 1) };
}

function Failure({ locale, retry }: { locale: AppLocale; retry: () => void }) {
  return <p className={styles.state} role="alert">{proofsText(locale, "pfError")}<FanAction variant="text" onClick={retry}>{proofsText(locale, "pfRetry")}</FanAction></p>;
}

type Props = { locale: AppLocale; slug: string };

export function ProofsScreen({ locale, slug }: Props) {
  const auth = useByUsAuth();
  const getToken = useCallback<TokenGetter>(
    () => (auth.ready && auth.authenticated ? auth.getAccessToken() : Promise.resolve(null)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [auth.ready, auth.authenticated],
  );
  const history = useProofResource(() => (auth.ready ? listMyProofs(getToken, slug) : new Promise<never>(() => {})), [slug, auth.ready, getToken]);
  const board = useProofResource(async () => {
    const token = auth.ready && auth.authenticated ? await auth.getAccessToken().catch(() => null) : null;
    return listProofBoard(slug, undefined, token);
  }, [slug, auth.ready, auth.authenticated]);
  const missions = useProofResource(() => (auth.ready ? listProofMissions(getToken, slug) : new Promise<never>(() => {})), [slug, auth.ready, getToken]);
  // A link names what to open: the passport 07 card a kind (?type=sns_post), the page's certification list one mission
  // (?type=sns_post&mission=<id>&platform=<network>). An unknown kind is no link.
  const params = useSearchParams();
  const linkedType = proofTypeSchema.safeParse(params?.get("type")).data ?? null;
  const linkedMission = params?.get("mission") ?? null;
  const linkedPlatform = params?.get("platform") ?? null;
  // Only a kind chip the member pressed; the link's kind is never stored here.
  const [chosenType, setChosenType] = useState<ProofType | null>(null);
  const [picked, setPicked] = useState<Picked[]>([]);
  const [note, setNote] = useState("");
  const [publish, setPublish] = useState(false);
  const [amountVisible, setAmountVisible] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  // The member confirms the covers after looking at the pictures in the mask tool; any change to the pictures asks again.
  const [covered, setCovered] = useState(false);
  const [resubmitting, setResubmitting] = useState<MyProofItem | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<ProofFailure | null>(null);
  const counter = useRef(0);
  const attempt = useRef<ProofAttempt | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), []);

  const addFiles = (files: FileList | null) => {
    if (!files) return;
    const room = PROOF_MAX_IMAGES - picked.length;
    const next = Array.from(files).slice(0, Math.max(0, room)).map((file) => {
      const url = URL.createObjectURL(file);
      urls.current.push(url);
      return { id: `p${counter.current++}`, file, url, masks: [] };
    });
    setPicked((current) => [...current, ...next]);
    setCovered(false);
  };
  const missionList = missions.state.status === "ready" ? missions.state.data : [];
  const types = SUBMITTABLE_PROOF_TYPES.filter((type) => missionList.some((item) => item.proofType === type));
  // The pictures are uploaded to one mission and the server stores the proof on it, so a link is followed to the letter: its kind stays
  // chosen even when the page has no mission of that kind left, and a mission is sent to only when it is of the link's kind, on the
  // link's network if it names one, the link's own mission if it names one, and open to this member. A named mission that left the list
  // (closed) is stood in for by the others that pass the rest, and by none when the link names no kind: its kind is then unknown.
  // Nothing outside the link is picked; another kind opens when its chip is pressed. With several kinds on offer and no link, none is
  // preselected: a first kind chosen for the member took membership proofs that were SNS shares (12/24).
  const onLink = !resubmitting && Boolean(linkedType || linkedMission || linkedPlatform) && (chosenType === null || chosenType === linkedType);
  const linkedGone = Boolean(linkedMission) && !missionList.some((item) => item.missionId === linkedMission);
  const linkTargets = !onLink ? null : missionList.filter((item) => (!linkedType || item.proofType === linkedType)
    && (!linkedPlatform || item.platform === linkedPlatform) && (!linkedMission || (linkedGone ? Boolean(linkedType) : item.missionId === linkedMission)));
  const proofType = (resubmitting?.proofType ?? (linkTargets ? linkedType ?? linkTargets[0]?.proofType : chosenType ?? (types.length === 1 || types[0] === LIVE_PURCHASE_PROOF ? types[0] : undefined))) as ProofType | undefined;
  // No kind yet and no link that names one: the member picks first, so nothing below the chips is offered.
  const awaitingKind = !proofType && !onLink;
  const candidates = linkTargets ?? missionList.filter((item) => item.proofType === proofType);
  const mission = candidates.find((item) => item.submittable) ?? (linkTargets ? undefined : candidates[0]);
  // Why nothing can be sent: the state of a mission the link itself names, never the state of a stand-in.
  const blocked = resubmitting || awaitingKind || mission?.submittable ? null : (!onLink || !linkedGone ? candidates[0]?.unavailableReason : null) ?? "NO_MISSION";
  // An SNS post screenshot fills slot 07 only; it is never shown on the verified board.
  const publishable = proofType !== SNS_POST_PROOF;
  const canSubmit = !busy && !awaitingKind && Boolean(mission) && !blocked && picked.length > 0 && covered && (resubmitting || privacy);

  const submit = async () => {
    if (!mission || !proofType) return;
    setBusy(true);
    setFailure(null);
    try {
      const trimmed = note.trim() ? note.trim().slice(0, PROOF_NOTE_MAX) : undefined;
      const consent = publishable && publish;
      // The draft (request key, ordered uploads, photo hashes) belongs to this member, this proof (or its revision) and exactly these fields and
      // pictures. Same again after a lost answer: nothing is uploaded twice and the server finds the first result. Anything else starts over.
      const signature = JSON.stringify([auth.user?.id ?? null, resubmitting ? [resubmitting.submissionId, resubmitting.revision] : null, mission.missionId, proofType, trimmed ?? null, consent, consent ? amountVisible : null, picked.map((item) => [item.id, item.masks])]);
      if (attempt.current?.signature !== signature) attempt.current = { signature, requestKey: crypto.randomUUID(), uploadIds: [], imagePhash: null };
      const current = attempt.current;
      if (!current.imagePhash) {
        const encoded = await Promise.all(picked.map((item) => maskAndEncode(item.file, item.masks)));
        for (const item of encoded.slice(current.uploadIds.length)) current.uploadIds.push(await uploadProofImage(getToken, mission.missionId, item.blob));
        current.imagePhash = encoded.map((item) => item.phash);
      }
      if (resubmitting) await resubmitProof(getToken, resubmitting.submissionId, { requestKey: current.requestKey, expectedRevision: resubmitting.revision, uploadId: current.uploadIds[0], uploadIds: current.uploadIds, imagePhash: current.imagePhash, note: trimmed, locale });
      else await submitProof(getToken, { creator: slug, proofType, uploadId: current.uploadIds[0], uploadIds: current.uploadIds, publishConsent: consent, amountVisible: consent ? amountVisible : null, imagePhash: current.imagePhash, note: trimmed, locale, requestKey: current.requestKey });
      attempt.current = null;
      setPicked([]); setNote(""); setPrivacy(false); setCovered(false); setResubmitting(null);
      history.retry();
    } catch (error) {
      if (!attemptSurvives(error)) attempt.current = null;
      setFailure(error instanceof ProofRequestError ? error.kind : "generic");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <h1>{proofsText(locale, (proofType ?? linkedType) === SNS_POST_PROOF ? "pfTitleSns" : "pfTitle")}</h1>
      {missions.state.status === "loading" ? <p className={styles.state}>{proofsText(locale, "pfLoading")}</p> : null}
      {missions.state.status === "error" && missions.state.auth ? <p className={styles.state}><GuestLoginAction locale={locale} returnTo={`/c/${slug}/proofs?${new URLSearchParams({ ...Object.fromEntries(params ?? []), locale })}`} variant="primary" /></p> : null}
      {missions.state.status === "error" && !missions.state.auth ? <Failure locale={locale} retry={missions.retry} /> : null}
      {missions.state.status === "ready" && !types.length ? <p className={styles.state}>{proofsText(locale, "pfNoMission")}</p> : null}
      {missions.state.status === "ready" && types.length ? (
      <section className={styles.panel} aria-labelledby="pf-form">
        <fieldset className={styles.types} disabled={busy || Boolean(resubmitting)}>
          <legend id="pf-form" className={styles.label}>{proofsText(locale, "pfTypeLabel")}</legend>
          {types.map((type) => (
            <label key={type} className={styles.chip} data-selected={proofType === type}>
              <input type="radio" name="proofType" value={type} checked={proofType === type} onChange={() => setChosenType(type)} />
              {proofsText(locale, PROOF_TYPE_KEY[type])}
            </label>
          ))}
        </fieldset>
        {awaitingKind ? <p className={styles.state} data-proof-pick>{proofsText(locale, "pfPickType")}</p> : null}
        {!awaitingKind ? (
        <>
        {proofType ? <p className={styles.body} data-proof-lead>{proofsText(locale, proofType === SNS_POST_PROOF ? "pfLeadSns" : proofType === "membership" ? "pfLeadMembership" : proofType === LIVE_PURCHASE_PROOF ? "pfLeadLive" : "pfLeadPurchase")}</p> : null}
        {proofType === SNS_POST_PROOF || proofType === "membership" ? <FanAction className={styles.shareLink} variant="text" size="sm" href={`/c/${slug}/certifications?tab=missions&locale=${locale}`}>{proofsText(locale, "pfShareLink")}</FanAction> : null}
        <div className={styles.field}>
          <span className={styles.label}>{proofsText(locale, "pfImages")}</span>
          <p className={styles.notice} role="note" data-proof-privacy-notice>{proofsText(locale, proofType === SNS_POST_PROOF ? "pfMaskNoticeSns" : "pfMaskNotice")}</p>
          {picked.length ? <p className={styles.label}>{proofsText(locale, "pfMaskHint")}</p> : null}
          <div className={styles.images}>
            {picked.map((item) => (
              <ProofImageMask key={item.id} locale={locale} src={item.url} masks={item.masks}
                onChange={(masks) => setPicked((current) => current.map((entry) => (entry.id === item.id ? { ...entry, masks } : entry)))}
                onRemove={() => { setPicked((current) => current.filter((entry) => entry.id !== item.id)); setCovered(false); }} />
            ))}
            {picked.length < PROOF_MAX_IMAGES ? (
              <label className={styles.addImage}>
                <ImagePlus size={24} aria-hidden />
                {proofsText(locale, "pfAddImage")}
                <input type="file" accept="image/*" multiple className={styles.fileInput} onChange={(event) => { addFiles(event.target.files); event.target.value = ""; }} />
              </label>
            ) : null}
          </div>
          {picked.length ? <label className={styles.check}><input type="checkbox" checked={covered} onChange={(event) => setCovered(event.target.checked)} required />{proofsText(locale, "pfMaskConfirm")}</label> : null}
        </div>
        <label className={styles.field}>
          <span className={styles.label}>{proofsText(locale, "pfNote")}</span>
          <input className={styles.input} value={note} maxLength={PROOF_NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
        </label>
        {!resubmitting ? (
          <>
            {publishable ? <label className={styles.check}><input type="checkbox" checked={publish} onChange={(event) => setPublish(event.target.checked)} />{proofsText(locale, "pfPublish")}</label> : null}
            {publishable && publish ? <label className={styles.check}><input type="checkbox" checked={amountVisible} onChange={(event) => setAmountVisible(event.target.checked)} />{proofsText(locale, "pfAmountVisible")}</label> : null}
            <label className={styles.check}><input type="checkbox" checked={privacy} onChange={(event) => setPrivacy(event.target.checked)} required />{proofsText(locale, "pfPrivacy")}</label>
          </>
        ) : null}
        {blocked ? <p className={styles.error} role="alert">{proofsText(locale, blocked === "NO_MISSION" ? "pfNoMission" : blocked === "PROOF_MONTHLY_LIMIT" ? "pfErrLimit" : blocked === "PROOF_ALREADY_APPROVED" ? "pfErrApproved" : "pfErrOpen")}</p> : null}
        {failure ? <p className={styles.error} role="alert">{proofsText(locale, FAILURE_KEY[failure])}</p> : null}
        <FanAction variant="primary" disabled={!canSubmit} onClick={submit}>
          {busy ? proofsText(locale, "pfSubmitting") : proofsText(locale, resubmitting ? "pfResubmit" : "pfSubmit")}
        </FanAction>
        </>
        ) : null}
      </section>
      ) : null}
      <section className={styles.panel} aria-labelledby="pf-history">
        <h2 id="pf-history">{proofsText(locale, "pfHistory")}</h2>
        {history.state.status === "loading" ? <p className={styles.state}>{proofsText(locale, "pfLoading")}</p> : null}
        {history.state.status === "error" && history.state.auth ? <FanLockedRows rows={2} /> : null}
        {history.state.status === "error" && !history.state.auth ? <Failure locale={locale} retry={history.retry} /> : null}
        {history.state.status === "ready" ? <ProofHistory locale={locale} items={history.state.data} onResubmit={(item) => { setResubmitting(item); setFailure(null); }} /> : null}
      </section>
      <section className={styles.panel} aria-labelledby="pf-board">
        <h2 id="pf-board">{proofsText(locale, "pfBoard")}</h2>
        {board.state.status === "loading" ? <p className={styles.state}>{proofsText(locale, "pfLoading")}</p> : null}
        {board.state.status === "error" ? <Failure locale={locale} retry={board.retry} /> : null}
        {board.state.status === "ready" ? <ProofBoardList locale={locale} items={board.state.data.items} onChanged={board.retry} /> : null}
      </section>
    </div>
  );
}
