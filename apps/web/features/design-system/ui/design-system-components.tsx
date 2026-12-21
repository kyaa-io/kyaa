"use client";

import { useState, type ReactNode } from "react";
import type { AdminLocale } from "../../../components/admin/operations-shell";
import { FanAction } from "../../../components/fan-ui/fan-action";
import { FanDialog } from "../../../components/fan-ui/fan-dialog";
import { FanHeading, FanSectionHeader } from "../../../components/fan-ui/fan-heading";
import { FanIcon } from "../../../components/fan-ui/fan-icon";
import { FanIconButton } from "../../../components/fan-ui/fan-icon-button";
import { Bell, Heart, MessageCircle, Share2, Star, Trash2 } from "../../../components/fan-ui/fan-icons";
import { FanLockedValue } from "../../../components/fan-ui/fan-locked-value";
import { FanNumber } from "../../../components/fan-ui/fan-number";
import { FanSectionLink } from "../../../components/fan-ui/fan-section-link";
import { FanSkeletonRows } from "../../../components/fan-ui/fan-skeleton";
import { FanState } from "../../../components/fan-ui/fan-state";
import { FanSurface } from "../../../components/fan-ui/fan-surface";
import { FanTabs } from "../../../components/fan-ui/fan-tabs";
import { FanTag } from "../../../components/fan-ui/fan-tag";
import { FanText } from "../../../components/fan-ui/fan-text";
import { showFanToast } from "../../../components/fan-ui/fan-toast";
import guide from "../component-guide.json";
import styles from "./design-system.module.css";

// Example labels. They are sample content for the showcase, in the two admin languages.
const noop = () => undefined;

const copy = {
  ko: {
    right: "맞는 예", wrong: "틀린 예", use: "쓰는 곳", blocked: "린트가 막음",
    apply: "응모하기", later: "나중에", share: "공유", notices: "공지", seeAll: "전체 보기", noticeDesc: "크리에이터가 올린 공지를 모았어요",
    creator: "윤아", date: "12월 21일", empty: "아직 쓴 글이 없어요", write: "글쓰기", emptyDesc: "첫 글을 쓰면 팬들이 볼 수 있어요",
    post: "주말 팬미팅 후기", reply: "댓글 3", notice: "공지", tagCount: "새 글 12개",
    deletePost: "글 삭제", deleteTitle: "이 글을 삭제할까요?", delete: "삭제", cancel: "취소", close: "닫기", saved: "저장했어요", savedTitle: "저장했어요", ok: "확인",
    alerts: "알림", more: "더 보기", points: "포인트", unit: "P", lockedLine: "로그인하면 내 포인트가 보여요",
    tabs: "팬페이지 보기", board: "게시판", schedule: "일정", gallery: "갤러리", allTab: "전체", hobby: "취미", brand: "브랜드", copyLink: "링크 복사", copied: "링크를 복사했어요", like: "좋아요", liked: "좋아요를 눌렀어요",
  },
  en: {
    right: "Do", wrong: "Don't", use: "Use for", blocked: "Blocked by lint",
    apply: "Enter", later: "Later", share: "Share", notices: "Notices", seeAll: "See all", noticeDesc: "Notices posted by the creator",
    creator: "Yuna", date: "Dec 21", empty: "No posts yet", write: "Write", emptyDesc: "Fans can see your first post",
    post: "Weekend fan meeting review", reply: "3 comments", notice: "Notice", tagCount: "12 new posts",
    deletePost: "Delete post", deleteTitle: "Delete this post?", delete: "Delete", cancel: "Cancel", close: "Close", saved: "Saved", savedTitle: "Saved", ok: "OK",
    alerts: "Notifications", more: "Show more", points: "Points", unit: "P", lockedLine: "Log in to see your points",
    tabs: "Fan page views", board: "Board", schedule: "Schedule", gallery: "Gallery", allTab: "All", hobby: "Hobby", brand: "Brand", copyLink: "Copy link", copied: "Link copied", like: "Like", liked: "Liked",
  },
} as const;
type Copy = (typeof copy)[AdminLocale];

function DialogExample({ t, confirm }: { t: Copy; confirm: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <FanAction variant="neutral" size="sm" onClick={() => setOpen(true)}>{confirm ? t.deletePost : t.saved}</FanAction>
    {confirm
      ? <FanDialog open={open} onOpenChange={setOpen} size="sm" title={t.deleteTitle} closeLabel={t.close} primary={{ label: t.delete, variant: "danger", onClick: () => setOpen(false) }} secondary={{ label: t.cancel, onClick: () => setOpen(false) }} />
      : <FanDialog open={open} onOpenChange={setOpen} size="sm" title={t.savedTitle} closeLabel={t.close} primary={{ label: t.ok, onClick: () => setOpen(false) }} />}
  </>;
}

function LikeExample({ t }: { t: Copy }) {
  const [liked, setLiked] = useState(false);
  return <FanAction variant={liked ? "primary" : "neutral"} size="sm" leadingIcon={<FanIcon icon={Heart} size={16} filled={liked} />} aria-pressed={liked}
    onClick={() => { setLiked(!liked); showFanToast({ title: t.liked }); }}>{t.like}</FanAction>;
}

function rowExample(t: Copy, swapped = false) {
  return <div className={styles.exampleRow}>
    <FanText role={swapped ? "meta" : "item"}>{t.creator}</FanText>
    <FanText role={swapped ? "item" : "meta"}>{t.date}</FanText>
  </div>;
}

/** [right, wrong] examples for each component, drawn with the real component. */
function examples(id: string, t: Copy, locale: AdminLocale): [ReactNode, ReactNode] {
  switch (id) {
    case "FanAction": return [
      <div key="r" className={styles.exampleRow}><FanAction variant="primary" onClick={noop}>{t.apply}</FanAction><FanAction variant="neutral" onClick={noop}>{t.later}</FanAction></div>,
      null];
    case "FanHeading": return [
      <FanSectionHeader key="r" as="h3" title={t.notices} action={{ label: t.seeAll, href: "/notices" }} />,
      <FanSectionHeader key="w" as="h3" title={t.notices} description={t.noticeDesc} />];
    case "FanText": return [rowExample(t), rowExample(t, true)];
    case "FanSkeleton": return [
      <FanSkeletonRows key="r" rows={3} variant="member" />,
      null];
    case "FanIcon": return [
      <div key="r" className={styles.exampleRow}><FanIcon icon={Heart} label={t.like} /><FanIcon icon={MessageCircle} label={t.reply} /><FanIcon icon={Share2} label={t.share} /></div>,
      <div key="w" className={styles.exampleRow}><FanIcon icon={Heart} filled size={24} label={t.like} /><FanIcon icon={MessageCircle} size={16} label={t.reply} /><FanIcon icon={Star} filled label={t.share} /></div>];
    case "FanState": return [
      <FanState key="r" kind="empty" title={t.empty} action={{ label: t.write, href: "/community" }} />,
      <FanState key="w" kind="info" title={t.empty} description={t.emptyDesc} icon={<FanIcon icon={MessageCircle} size={24} />} />];
    case "FanSurface": return [
      <FanSurface key="r" appearance="list" as="div"><div className={styles.listRow}><FanText role="row-title">{t.post}</FanText><FanText role="meta">{t.reply}</FanText></div><div className={styles.listRow}><FanText role="row-title">{t.post}</FanText><FanText role="meta">{t.reply}</FanText></div></FanSurface>,
      null];
    case "FanTag": return [
      <div key="r" className={styles.exampleRow}><FanTag tone="notice">{t.notice}</FanTag><FanText role="row-title">{t.post}</FanText></div>,
      <div key="w" className={styles.exampleRow}><FanTag tone="notice">{t.tagCount}</FanTag><FanText role="row-title">{t.post}</FanText></div>];
    case "FanDialog": return [<DialogExample key="r" t={t} confirm />, <DialogExample key="w" t={t} confirm={false} />];
    case "FanIconButton": return [
      <FanIconButton key="r" aria-label={t.alerts}><FanIcon icon={Bell} /></FanIconButton>,
      <FanIconButton key="w" aria-label={t.deletePost}><FanIcon icon={Trash2} size={16} />{t.delete}</FanIconButton>];
    case "FanSectionLink": return [
      <div key="r" className={styles.exampleColumn}><div className={styles.exampleBetween}><FanHeading as="h3">{t.notices}</FanHeading><FanSectionLink href="/notices">{t.seeAll}</FanSectionLink></div><FanText role="row-title">{t.post}</FanText></div>,
      <div key="w" className={styles.exampleColumn}><FanHeading as="h3">{t.notices}</FanHeading><FanText role="row-title">{t.post}</FanText><FanAction variant="neutral" fullWidth onClick={noop}>{t.more}</FanAction></div>];
    case "FanNumber": return [
      <FanNumber key="r" value={12800} unit={t.unit} locale={locale} />,
      <FanText key="w" role="body">12800P</FanText>];
    case "FanLockedValue": return [
      <div key="r" className={styles.exampleColumn}><FanText role="meta">{t.points}</FanText><FanLockedValue locale={locale} /></div>,
      <div key="w" className={styles.exampleColumn}><FanText role="meta">{t.points}</FanText><FanLockedValue locale={locale} /><FanText role="meta">{t.lockedLine}</FanText></div>];
    case "FanTabs": return [
      <FanTabs key="r" variant="underline" label={t.tabs} current="board" items={[{ key: "board", label: t.board, onSelect: () => undefined }, { key: "schedule", label: t.schedule, onSelect: () => undefined }, { key: "gallery", label: t.gallery, onSelect: () => undefined }]} />,
      <FanTabs key="w" variant="chip" label={t.tabs} current="all" items={[{ key: "all", label: t.allTab, onSelect: () => undefined }, { key: "hobby", label: t.hobby, count: 0, onSelect: () => undefined }, { key: "brand", label: t.brand, count: 0, onSelect: () => undefined }]} />];
    case "FanToast": return [
      <FanAction key="r" variant="neutral" size="sm" onClick={() => showFanToast({ title: t.copied, tone: "success" })}>{t.copyLink}</FanAction>,
      <LikeExample key="w" t={t} />];
    default: return [null, null];
  }
}

export function DesignComponents({ locale }: { locale: AdminLocale }) {
  const t = copy[locale];
  return <div className={styles.componentGrid}>
    {guide.components.map((item) => {
      const [right, wrong] = examples(item.id, t, locale);
      return <FanSurface key={item.id} aria-labelledby={`component-${item.id}`}>
        <div className={styles.componentHead}>
          <FanHeading as="h2" id={`component-${item.id}`}>{item.id}</FanHeading>
          <code className={styles.value}>{item.file}</code>
          <FanText as="p" role="body">{item.use[locale]}</FanText>
        </div>
        <div className={styles.pair}>
          <figure className={styles.example} data-example="right">
            <div className={styles.stage}>{right}</div>
            <figcaption><FanTag tone="fan" size="sm">{t.right}</FanTag><FanText role="meta">{item.do[locale]}</FanText></figcaption>
          </figure>
          <figure className={styles.example} data-example="wrong">
            <div className={styles.stage}>{"dontCode" in item && item.dontCode ? <pre className={styles.value}>{item.dontCode}</pre> : wrong}</div>
            <figcaption><FanTag tone="neutral" size="sm">{t.wrong}</FanTag><FanText role="meta">{item.dont[locale]}</FanText>{"rule" in item && item.rule ? <FanText role="meta">{`${t.blocked} ${item.rule}`}</FanText> : null}</figcaption>
          </figure>
        </div>
      </FanSurface>;
    })}
  </div>;
}
