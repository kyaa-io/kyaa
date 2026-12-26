"use client";

import { useCallback, useEffect, useState } from "react";
import { FanAction } from "@/components/fan-ui/fan-action";
import styles from "./proof-review-panel.module.css";
import { proofTypeLabel } from "./proof-type-label";

type Locale = "ko" | "en";
export type ProofRequest = (url: string, method?: string, body?: unknown) => Promise<{ ok: boolean; status: number; data: unknown }>;

type Row = {
  id: string; status: string; revision: number; createdAt: string; proofType: string; publishConsent: boolean; amountVisible: boolean;
  applicantName?: string | null; creatorName?: string | null; duplicateOf: string[]; rejectionReason?: string | null;
  uploadIds?: string[]; postBody?: string | null; suggestedKind?: string | null; applicantLocale?: string | null;
};

const TEXT = {
  ko: {
    status: "상태", pending: "대기", in_review: "심사 중", approved: "승인", rejected: "반려", changes_requested: "보완 요청",
    applicant: "신청자", creator: "크리에이터", type: "인증 종류", consent: "공개 동의", amount: "금액 공개", flags: "주의", actions: "결정", submitted: "제출",
    yes: "예", no: "아니오", dup: "중복 가능성", empty: "심사를 기다리는 증빙이 없어요.", loading: "불러오는 중",
    pointReviews: "포인트 회수 심사", member: "회원", page: "페이지", stamp: "스탬프", points: "포인트", pointReason: "사유", at: "시각", more: "더 보기", pointEmpty: "회수할 포인트가 없어요.", body: "게시글", viewImage: "이미지 보기", hideImage: "이미지 닫기", imageAlt: "제출 이미지", imageFailed: "이미지를 불러오지 못했습니다.", NOT_FOUND: "이미지를 찾을 수 없습니다.", reason: "사유", approve: "승인", reject: "반려", changes: "보완 요청", refresh: "새로고침",
    done: "처리했습니다.", replayed: "이미 처리됨",
    suggested: "추천 종류", applicantLang: "신청자 언어 · 사유는 이 언어로 채워져요", presetLabel: "자주 쓰는 사유", presetNone: "사유 고르기", presetWrongKind: "다른 인증 종류로 다시 내 주세요", presetNoMark: "계정·크리에이터 언급이 안 보여요", presetUnreadable: "화면이 잘리거나 흐려요",
    REVISION_CONFLICT: "다른 관리자가 먼저 처리했습니다. 새로고침하세요.", INVALID_TRANSITION: "이 상태에서는 처리할 수 없습니다.",
    PROOF_STAMP_UNAVAILABLE: "스탬프를 줄 수 없어 승인하지 못했어요.", FAN_WEB_ACTIVE_ACCOUNT_REQUIRED: "이용 제한 회원이라 승인할 수 없어요.", GROUP_WALLET_UNAVAILABLE: "지갑 기능이 꺼져 있어 처리하지 못했어요.", GROUP_WALLET_WRITE_FENCED: "지갑 변경이 잠시 멈춰 있어요. 잠시 후 다시 시도해 주세요.", REASON_REQUIRED: "사유를 3자 이상 적어 주세요.",
    ADMIN_REQUIRED: "관리자 권한이 필요합니다.", failed: "처리하지 못했습니다.", PROOF_ALREADY_APPROVED: "같은 플랫폼으로 이미 승인된 인증이 있습니다.",
    voidTitle: "스탬프 무효", stampId: "스탬프 번호", sanction: "제재도 함께 적용", voidRun: "무효로 하기", voided: "무효 처리했습니다.", titleRevoked: "찐팬 칭호를 뺐어요.", noTitle: "해제할 찐팬 칭호가 없습니다.",
    STAMP_NOT_FOUND: "스탬프를 찾을 수 없습니다.", correction: "포인트 회수", review: "심사가 필요한 포인트 회수예요.", corrected: "포인트를 회수했어요.", none: "회수할 포인트가 없어요.",
  },
  en: {
    status: "Status", pending: "Pending", in_review: "In review", approved: "Approved", rejected: "Rejected", changes_requested: "Resubmission requested",
    applicant: "Applicant", creator: "Creator", type: "Proof type", consent: "Public consent", amount: "Amount visible", flags: "Warnings", actions: "Actions", submitted: "Submitted",
    yes: "Yes", no: "No", dup: "Possible duplicate", empty: "No proofs waiting.", loading: "Loading",
    pointReviews: "Point clawback reviews", member: "Member", page: "Page", stamp: "Stamp", points: "Points", pointReason: "Reason", at: "Time", more: "Load more", pointEmpty: "No point clawbacks to review.", body: "Post text", viewImage: "View image", hideImage: "Hide image", imageAlt: "Submitted image", imageFailed: "Could not load the image.", NOT_FOUND: "Image not found.", reason: "Reason", approve: "Approve", reject: "Reject", changes: "Request resubmission", refresh: "Refresh",
    done: "Done.", replayed: "Already handled. Showing the earlier result.",
    suggested: "Suggested kind", applicantLang: "Applicant's language · preset reasons are filled in this language", presetLabel: "Common reasons", presetNone: "Pick a reason", presetWrongKind: "Submit under another proof kind", presetNoMark: "Account or creator mention missing", presetUnreadable: "Cropped or blurry",
    REVISION_CONFLICT: "Another admin handled this first. Refresh.", INVALID_TRANSITION: "Not allowed in this state.",
    PROOF_STAMP_UNAVAILABLE: "No stamp could be issued, so approval was not applied.", FAN_WEB_ACTIVE_ACCOUNT_REQUIRED: "This member is restricted, so this can't be approved.", GROUP_WALLET_UNAVAILABLE: "The wallet is turned off, so this couldn't be processed.", GROUP_WALLET_WRITE_FENCED: "Wallet changes are paused, so this couldn't be processed.", REASON_REQUIRED: "Enter a reason of at least 3 characters.",
    ADMIN_REQUIRED: "Admin rights are required.", failed: "Could not complete.", PROOF_ALREADY_APPROVED: "A proof for the same network is already approved.",
    voidTitle: "Void a stamp", stampId: "Stamp ID", sanction: "Include sanction", voidRun: "Void", voided: "Stamp voided.", titleRevoked: "Jjinfan title revoked.", noTitle: "No active jjinfan title to revoke.",
    STAMP_NOT_FOUND: "Stamp not found.", correction: "Point correction", review: "Point correction needs review.", corrected: "Points corrected.", none: "No points to correct.",
  },
} as const;

// Reasons a reviewer picks most. The text goes to the member as written, so it is written in the member's language (Korean for a Korean
// member, English for everyone else) and names the kind to use and where to find it, not in the language of the admin screen.
const PRESETS = ["wrongKind", "noMark", "unreadable"] as const;
type Preset = (typeof PRESETS)[number];
const WHERE: Record<Locale, { share: string; typed: (kind: string) => string }> = {
  ko: { share: "크리에이터 페이지의 인증 목록 > SNS 공유 인증(게시물 주소로 내요)", typed: (kind) => `인증하기 > ${kind}` },
  en: { share: "the creator page's verification list > Social share proof (you submit the post address)", typed: (kind) => `Submit proof > ${kind}` },
};
// The preset reasons are Korean for a Korean member and English for everyone else. The tag shows that language, and the member's own
// language when it is a third one (FR → EN), so a reviewer on the English admin screen sees why Korean text appears.
const reasonLocale = (row: Row): Locale => ((row.applicantLocale ?? "ko") === "ko" ? "ko" : "en");
function applicantLangTag(row: Row): string {
  const own = (row.applicantLocale ?? "ko").toUpperCase();
  const reason = reasonLocale(row).toUpperCase();
  return own === reason ? reason : `${own} → ${reason}`;
}
function presetReason(preset: Preset, row: Row): string {
  const locale = reasonLocale(row);
  const chosen = proofTypeLabel(row.proofType, locale);
  if (preset === "noMark") return locale === "ko" ? "화면에 내 계정 이름과, 크리에이터를 언급한 글(이름·태그·해시태그)이 함께 보이지 않아요. 둘 다 보이게 다시 캡처해 내 주세요." : "The screenshot doesn't show your account name together with a post that mentions the creator (name, tag or hashtag). Please capture it again so both are visible.";
  if (preset === "unreadable") return locale === "ko" ? "화면이 잘리거나 흐려서 확인할 수 없어요. 전체 화면이 또렷하게 보이도록 다시 내 주세요." : "The screenshot is cropped or blurry, so we can't check it. Please submit the full screen, clearly.";
  const target = row.suggestedKind && row.suggestedKind !== row.proofType ? row.suggestedKind : null;
  if (locale === "ko") {
    if (!target) return `고르신 ‘${chosen}’이 아니라 다른 종류로 내야 하는 화면이에요. 인증하기에서 종류 설명을 보고 다시 내 주세요. 반려된 제출은 이번 달 제출 횟수에 들어가지 않아요.`;
    const where = target === "share" ? WHERE.ko.share : WHERE.ko.typed(proofTypeLabel(target, "ko"));
    return `고르신 ‘${chosen}’이 아니라 ‘${proofTypeLabel(target, "ko")}’ 인증으로 내야 하는 화면이에요. ${where}에서 다시 내 주세요. 반려된 제출은 이번 달 제출 횟수에 들어가지 않아요.`;
  }
  if (!target) return `This screen belongs to a different kind than “${chosen}”. Check the kind descriptions under Submit proof and submit it again. A rejected submission doesn't count toward this month's limit.`;
  const where = target === "share" ? WHERE.en.share : WHERE.en.typed(proofTypeLabel(target, "en"));
  return `This screen belongs under “${proofTypeLabel(target, "en")}”, not “${chosen}”. Please submit it again from ${where}. A rejected submission doesn't count toward this month's limit.`;
}

type PointRow = { id: string; stampId: string; appUserId: string; celebrityId: string; amount: number; reason?: string | null; voidReason?: string | null; createdAt: string };
const short = (value: string) => value.slice(0, 8);

const FILTERS = ["pending", "in_review", "approved", "rejected", "changes_requested"] as const;

export function ProofReviewPanel({ locale, request, canWrite }: { locale: Locale; request: ProofRequest; canWrite: boolean }) {
  const t = TEXT[locale];
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>("pending");
  const [rows, setRows] = useState<Row[] | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [stampId, setStampId] = useState("");
  const [voidReason, setVoidReason] = useState("");
  const [sanction, setSanction] = useState(false);
  const [view, setView] = useState<"queue" | "points">("queue");
  const [points, setPoints] = useState<PointRow[] | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [images, setImages] = useState<Record<string, string>>({});

  const codeText = (data: unknown) => {
    const code = (data as { error?: { code?: string } } | null)?.error?.code;
    return (code && (t as Record<string, string>)[code]) || t.failed;
  };

  const load = useCallback(async () => {
    setRows(null);
    const res = await request(`/api/admin/proof-submissions?status=${filter}`);
    if (!res.ok) { setMessage({ text: codeText(res.data), error: true }); setRows([]); return; }
    setRows(((res.data as { submissions?: Row[] }).submissions) ?? []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, request]);
  useEffect(() => { if (view === "queue") void load(); }, [load, view]);

  const loadPoints = useCallback(async (append: boolean, before?: string) => {
    if (!append) setPoints(null);
    const res = await request(`/api/admin/proof-submissions/point-reviews${before ? `?before=${encodeURIComponent(before)}` : ""}`);
    if (!res.ok) { setMessage({ text: codeText(res.data), error: true }); if (!append) setPoints([]); return; }
    const data = res.data as { reviews?: PointRow[]; hasMore?: boolean };
    setPoints((current) => [...(append ? current ?? [] : []), ...(data.reviews ?? [])]);
    setHasMore(Boolean(data.hasMore));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [request]);
  useEffect(() => { if (view === "points") { setMessage(null); void loadPoints(false); } }, [view, loadPoints]);

  // The signed link lasts two minutes and is only kept in memory; it is dropped when it expires or fails to load.
  async function toggleImage(row: Row, uploadId: string) {
    if (images[uploadId]) { setImages(({ [uploadId]: _gone, ...rest }) => rest); return; }
    const res = await request(`/api/admin/proof-submissions/${row.id}/images/${uploadId}`);
    const image = (res.data as { image?: { url: string; expiresInSeconds: number } } | null)?.image;
    if (!res.ok || !image) { setMessage({ text: codeText(res.data), error: true }); return; }
    setImages((current) => ({ ...current, [uploadId]: image.url }));
    window.setTimeout(() => setImages(({ [uploadId]: _gone, ...rest }) => rest), image.expiresInSeconds * 1000);
  }

  async function decide(row: Row, decision: "approved" | "rejected" | "changes_requested") {
    const reason = reasons[row.id]?.trim();
    if (decision !== "approved" && (!reason || reason.length < 3)) { setMessage({ text: t.REASON_REQUIRED, error: true }); return; }
    setBusy(true); setMessage(null);
    const res = await request(`/api/admin/proof-submissions/${row.id}/review`, "POST", { expectedRevision: row.revision, decision, ...(reason ? { reason } : {}) });
    setBusy(false);
    if (!res.ok) { setMessage({ text: codeText(res.data), error: true }); return; }
    const submission = (res.data as { submission?: { replayed?: boolean; points?: number } }).submission;
    const paid = decision === "approved" && !submission?.replayed && typeof submission?.points === "number" ? ` ${t.points} ${submission.points}P` : "";
    setMessage({ text: `${submission?.replayed ? t.replayed : t.done}${paid}`, error: false });
    await load();
  }

  async function voidStamp() {
    if (voidReason.trim().length < 3) { setMessage({ text: t.REASON_REQUIRED, error: true }); return; }
    setBusy(true); setMessage(null);
    const res = await request(`/api/admin/passport-stamps/${stampId.trim()}/void`, "POST", {
      requestKey: `void-${stampId.trim()}`, reason: voidReason.trim(), sanction,
    });
    setBusy(false);
    if (!res.ok) { setMessage({ text: codeText(res.data), error: true }); return; }
    const r = (res.data as { result: { replayed: boolean; pointCorrection: "none" | "corrected" | "review"; jjinfanRevoked?: boolean } }).result;
    const title = r.jjinfanRevoked ? ` ${t.titleRevoked}` : sanction ? ` ${t.noTitle}` : "";
    setMessage({ text: `${r.replayed ? t.replayed : t.voided} ${t.correction}: ${t[r.pointCorrection]}${title}`, error: false });
  }

  return (
    <section className={styles.panel}>
      <div className={styles.bar}>
        {FILTERS.map((f) => (
          <FanAction key={f} variant="neutral" aria-current={view === "queue" && f === filter ? "true" : undefined} onClick={() => { setView("queue"); setFilter(f); }}>{t[f]}</FanAction>
        ))}
        <FanAction variant="neutral" aria-current={view === "points" ? "true" : undefined} onClick={() => setView("points")}>{t.pointReviews}</FanAction>
        <FanAction variant="text" onClick={() => void (view === "points" ? loadPoints(false) : load())}>{t.refresh}</FanAction>
      </div>
      {message ? <p role={message.error ? "alert" : "status"} className={message.error ? styles.error : styles.status}>{message.text}</p> : null}
      {view === "points" ? (points === null ? <p className={styles.status}>{t.loading}</p> : points.length === 0 ? <p className={styles.status}>{t.pointEmpty}</p> : (
        <>
          <div className={styles.tableScroll} role="region" tabIndex={0} aria-label={t.pointReviews}>
            <table className={`${styles.table} ${styles.pointsTable}`}>
              <thead><tr><th>{t.at}</th><th>{t.points}</th><th>{t.member}</th><th>{t.page}</th><th>{t.stamp}</th><th>{t.pointReason}</th></tr></thead>
              <tbody>
                {points.map((p) => (
                  <tr key={p.id}>
                    <td className={styles.nowrap}>{p.createdAt.slice(0, 16).replace("T", " ")}</td>
                    <td className={styles.nowrap}>{p.amount}</td>
                    <td className={styles.nowrap}>{short(p.appUserId)}</td>
                    <td className={styles.nowrap}>{short(p.celebrityId)}</td>
                    <td className={styles.nowrap}>{short(p.stampId ?? "-")}</td>
                    <td className={styles.body}>{p.voidReason ?? p.reason ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {hasMore ? <div className={styles.buttons}><FanAction variant="neutral" onClick={() => void loadPoints(true, points.at(-1)?.createdAt)}>{t.more}</FanAction></div> : null}
        </>
      )) : rows === null ? <p className={styles.status}>{t.loading}</p> : rows.length === 0 ? <p className={styles.status}>{t.empty}</p> : (
        <div className={styles.tableScroll} role="region" tabIndex={0} aria-label={t.actions}>
          <table className={styles.table}>
            <thead><tr>
              <th>{t.submitted}</th><th>{t.applicant}</th><th>{t.creator}</th><th>{t.type}</th><th>{t.body}</th><th>{t.consent}</th><th>{t.amount}</th><th>{t.flags}</th><th>{t.actions}</th>
            </tr></thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td>{row.createdAt.slice(0, 16).replace("T", " ")}</td>
                  <td>
                    <div>{row.applicantName ?? "-"}</div>
                    <span className={styles.lang} data-applicant-locale={row.applicantLocale ?? "ko"} title={t.applicantLang} aria-label={`${t.applicantLang}: ${applicantLangTag(row)}`}>{applicantLangTag(row)}</span>
                  </td>
                  <td>{row.creatorName ?? "-"}</td>
                  <td>
                    <div>{proofTypeLabel(row.proofType, locale)}</div>
                    {row.suggestedKind && row.suggestedKind !== row.proofType ? <div className={styles.suggest} data-suggested-kind={row.suggestedKind}>{t.suggested}: {proofTypeLabel(row.suggestedKind, locale)}</div> : null}
                    {(row.uploadIds ?? []).map((uid, i) => (
                      <div key={uid} className={styles.imageBox}>
                        <FanAction variant="text" onClick={() => void toggleImage(row, uid)}>{images[uid] ? t.hideImage : `${t.viewImage} ${i + 1}`}</FanAction>
                        {images[uid] ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img className={styles.image} src={images[uid]} alt={`${t.imageAlt} ${i + 1}`} referrerPolicy="no-referrer"
                            onError={() => { setImages(({ [uid]: _gone, ...rest }) => rest); setMessage({ text: t.imageFailed, error: true }); }} />
                        ) : null}
                      </div>
                    ))}
                  </td>
                  <td className={styles.body}>{row.postBody ?? "-"}</td>
                  <td>{row.publishConsent ? t.yes : t.no}</td>
                  <td>{row.amountVisible ? t.yes : t.no}</td>
                  <td>
                    {row.duplicateOf.length > 0 ? <span className={styles.warn}>{t.dup} ({row.duplicateOf.length})</span> : null}
                  </td>
                  <td>
                    {canWrite && (row.status === "pending" || row.status === "in_review") ? (
                      <div className={styles.actions}>
                        <select aria-label={t.presetLabel} value="" onChange={(e) => { const preset = e.target.value as Preset; if (preset) setReasons({ ...reasons, [row.id]: presetReason(preset, row) }); }}>
                          <option value="">{t.presetNone}</option>
                          {PRESETS.map((preset) => <option key={preset} value={preset}>{t[`preset${preset[0]!.toUpperCase()}${preset.slice(1)}` as "presetWrongKind"]}</option>)}
                        </select>
                        <textarea aria-label={t.reason} value={reasons[row.id] ?? ""} onChange={(e) => setReasons({ ...reasons, [row.id]: e.target.value })} />
                        <div className={styles.buttons}>
                          <FanAction variant="primary" disabled={busy} onClick={() => void decide(row, "approved")}>{t.approve}</FanAction>
                          <FanAction variant="neutral" disabled={busy} onClick={() => void decide(row, "rejected")}>{t.reject}</FanAction>
                          <FanAction variant="neutral" disabled={busy} onClick={() => void decide(row, "changes_requested")}>{t.changes}</FanAction>
                        </div>
                      </div>
                    ) : row.rejectionReason ?? t[row.status as keyof typeof t] ?? row.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {canWrite && view === "queue" ? (
        <div className={styles.voidBox}>
          <strong>{t.voidTitle}</strong>
          <input type="text" aria-label={t.stampId} placeholder={t.stampId} value={stampId} onChange={(e) => setStampId(e.target.value)} />
          <textarea aria-label={t.reason} value={voidReason} onChange={(e) => setVoidReason(e.target.value)} />
          <label><input type="checkbox" checked={sanction} onChange={(e) => setSanction(e.target.checked)} /> {t.sanction}</label>
          <div className={styles.buttons}><FanAction variant="neutral" disabled={busy || !stampId.trim()} onClick={() => void voidStamp()}>{t.voidRun}</FanAction></div>
        </div>
      ) : null}
    </section>
  );
}
