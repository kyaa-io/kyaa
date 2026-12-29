"use client";
import { throwIfAborted } from "@/features/reliability/client/throw-if-aborted";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { ImageOff } from "lucide-react";
import { useByUsAuth as usePrivy } from "@/features/auth/client/cognito-auth";
import { useByUsSession } from "@/components/byus-session-provider";
import type { ContentAsset } from "@/features/fan-posts/domain/content";
import { bodyImageShape } from "../domain/image-shape";
import type { AppLocale } from "@/i18n/locales";
import { contentCopy } from "@/i18n/catalogs/features__fan_posts__ui";
import { FanSkeleton } from "@/components/fan-ui/fan-skeleton";
import { FanAction } from "@/components/fan-ui/fan-action";
import styles from "./content.module.css";

const failedMark = <ImageOff size={24} strokeWidth={1.75} aria-hidden="true" />;

/** 261107-2 9.2: a photo that did not load inside a photo frame. It fills the frame (icon, one line, retry) so arrows and counters never sit on text. */
export function PhotoFailedFrame({ locale, onRetry }: { locale: AppLocale; onRetry: () => void }) {
  const copy = contentCopy(locale);
  return <span className={styles.failedFrame} role="status">
    {failedMark}
    <span>{copy.photoFailed}</span><FanAction variant="text" size="sm" onClick={onRetry}>{copy.retry}</FanAction>
  </span>;
}

export function ContentAssetImage({ asset, locale, alt, adminPreview = false, href, loading = "eager", anonymousPreview = false, noticeMedia = false, thumbnail = false, operatorChannelId, groupMedia = false, failure = "text", sourceAlt = false, onMissing }: { asset: ContentAsset; locale: AppLocale; alt: string; /** alt 가 크리에이터·외부가 쓴 원문(캡션·제목)이면 켠다. 번역하지 않는 원문임을 표식(data-source-text)으로 남긴다. */ sourceAlt?: boolean; adminPreview?: boolean; href?: string; loading?: "eager" | "lazy"; anonymousPreview?: boolean; noticeMedia?: boolean; thumbnail?: boolean; operatorChannelId?: string; failure?: "text" | "frame" | "icon"; groupMedia?: boolean; /** 사진을 끝내 못 열면 한 번 알린다. 빈 칸·오류 문구 대신 그 칸을 빼려는 목록이 쓴다. */ onMissing?: () => void }) {
  const auth = usePrivy(), session = useByUsSession(), copy = contentCopy(locale);
  const { ready, authenticated, getAccessToken } = auth;
  const tokenProvider = useRef(getAccessToken);
  const placeholder = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(loading !== "lazy");
  useEffect(() => {
    if (visible) return;
    if (loading !== "lazy" || typeof IntersectionObserver === "undefined") { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry?.isIntersecting) { setVisible(true); observer.disconnect(); }
    }, { rootMargin: "200px" });
    if (placeholder.current) observer.observe(placeholder.current);
    return () => observer.disconnect();
  }, [loading, visible]);
  useEffect(() => { tokenProvider.current = getAccessToken; }, [getAccessToken]);
  const [retry, setRetry] = useState(0), [snapshot, setSnapshot] = useState<{ key: string; url?: string; failed?: boolean }>();
  // 토큰 없이 읽는 경우(미리보기·비로그인)는 로그인 확인 전후가 같은 응답이라 한 키로 둔다. 확인이 끝났다고 같은 사진을 다시 받지 않는다.
  const anonymous = anonymousPreview || (ready && !authenticated);
  const viewer = anonymous ? "public" : `${auth.ready}:${auth.authenticated}:${session.ownerId ?? auth.user?.id}:${session.generation}`;
  const canRead = anonymousPreview || (ready && session.ready);
  const key = `${asset.id}:${thumbnail}:${noticeMedia}:${adminPreview}:${operatorChannelId ?? ""}:${groupMedia}:${viewer}:${retry}`;
  const shown = useRef<{ key: string; url?: string } | null>(null);
  useEffect(() => () => { if (shown.current?.url) URL.revokeObjectURL(shown.current.url); }, []);
  // 다른 사진·다른 독자·다시 시도로 키가 바뀌면 이전 사진 주소를 바로 놓는다.
  useEffect(() => { const previous = shown.current; if (previous && previous.key !== key) { if (previous.url) URL.revokeObjectURL(previous.url); shown.current = null; } }, [key]);
  useEffect(() => {
    if (!visible || !canRead || shown.current?.key === key) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const token = authenticated && !anonymousPreview ? await tokenProvider.current() : null;
        throwIfAborted(controller.signal);
        if (authenticated && !anonymousPreview && !token) throw new Error();
        const query = new URLSearchParams({ ...(adminPreview ? { admin: "1" } : {}), ...(thumbnail && !noticeMedia ? { size: "thumbnail" } : {}) }).toString();
        const url = groupMedia ? `/api/groups/media/${asset.id}?variant=${thumbnail ? "thumbnail" : "original"}` : operatorChannelId ? `/api/operator/channels/${operatorChannelId}/assets/${asset.id}` : `${noticeMedia ? "/api/public/notice-media" : "/api/content-assets"}/${asset.id}${query ? `?${query}` : ""}`;
        const response = await fetch(url, { cache: "no-store", credentials: "same-origin", signal: controller.signal, headers: token ? { Authorization: `Bearer ${token}` } : undefined });
        if (!response.ok) throw new Error();
        const blob = await response.blob(); throwIfAborted(controller.signal);
        const objectUrl = URL.createObjectURL(blob);
        if (shown.current?.url) URL.revokeObjectURL(shown.current.url);
        shown.current = { key, url: objectUrl }; setSnapshot({ key, url: objectUrl });
      } catch { if (!controller.signal.aborted) { shown.current = { key }; setSnapshot({ key, failed: true }); } }
    })();
    return () => { controller.abort(); };
  }, [key, asset.id, thumbnail, noticeMedia, adminPreview, operatorChannelId, groupMedia, anonymousPreview, authenticated, canRead, visible]);
  const current = snapshot?.key === key ? snapshot : null;
  const missing = useRef(onMissing);
  useEffect(() => { missing.current = onMissing; }, [onMissing]);
  const failed = Boolean(current?.failed);
  useEffect(() => { if (failed) missing.current?.(); }, [failed]);
  if (current?.url) {
    const image = <img className={styles.photo} src={current.url} alt={alt} data-source-text={sourceAlt ? "" : undefined} width={asset.width} height={asset.height} data-shape={bodyImageShape(asset.width, asset.height)} onError={() => setSnapshot({ key, failed: true })} />;
    return href ? <a href={href}>{image}</a> : image;
  }
  // A thumbnail shows the icon alone and names the failure for screen readers.
  if (current?.failed && failure === "frame") return <PhotoFailedFrame locale={locale} onRetry={() => setRetry(value => value + 1)} />;
  if (current?.failed && failure === "icon") return <span ref={placeholder} className={styles.failedIcon} role="status" aria-label={copy.photoFailed}>{failedMark}</span>;
  return <span ref={placeholder} className={styles.status} role={current?.failed ? "status" : undefined} aria-busy={current?.failed ? undefined : true} data-content-asset-placeholder={loading === "lazy" || undefined} style={{ "--content-asset-ratio": `${asset.width}/${asset.height}` } as CSSProperties}>{current?.failed ? copy.photoFailed : <FanSkeleton shape="block" width="100%" height="100%" className={styles.mediaLoading} />}{current?.failed && <button type="button" className={styles.button} onClick={() => setRetry(value => value + 1)}>{copy.retry}</button>}</span>;
}
