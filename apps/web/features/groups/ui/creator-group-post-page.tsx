"use client";
import {DukjilProvider} from "@/features/dukjil/ui/dukjil-provider";
import type { AppLocale } from '@/i18n/locales';
import type { PublishedCelebrity } from '@/server/content/content-domain';
import { FanSiteFooter } from '@/components/fan-shell/fan-site-footer';
import { FanPostDetail } from '@/features/fan-posts/ui/fan-post-detail';
import { GroupShell } from './group-shell';
import { PostDetailMore } from '@/features/fan-posts/ui/post-detail-more';
import { PostBoardList } from '@/features/fan-posts/ui/post-board-list';
import { useCallback, useState } from 'react';
import styles from './groups.module.css';

/** 글 상세: 본문 열(본문·댓글·게시판 목록) + 이번 주 인기글과 배너 레일(1024 미만에서는 목록 아래). */
export function CreatorGroupPostPage({celebrity,postId,locale}:{celebrity:PublishedCelebrity;postId:string;locale:AppLocale}) {
 const brand=celebrity.roles.includes("brand");
 // 게시판 목록에 보이는 글은 인기글에서 뺀다. 글이 바뀌면 새 목록이 올 때까지 모른다.
 const [listed,setListed]=useState<{postId:string;ids:readonly string[]|null}>({postId,ids:null});
 const onListed=useCallback((ids:readonly string[]|null)=>setListed({postId,ids}),[postId]);
 return <DukjilProvider slug={celebrity.slug} locale={locale}><GroupShell locale={locale} fanpage={!brand}><div className={`${styles.creatorPostLayout} ${styles.creatorPostDetailLayout}`}><div className={styles.creatorPostRead}><FanPostDetail expectedSlug={celebrity.slug} creatorName={celebrity.name} postId={postId} locale={locale} presentation="board"/><PostBoardList slug={celebrity.slug} postId={postId} locale={locale} creatorName={celebrity.name} onListed={onListed}/></div><PostDetailMore slug={celebrity.slug} postId={postId} locale={locale} banner={!brand} ads listedIds={listed.postId===postId?listed.ids:null}/></div></GroupShell><FanSiteFooter locale={locale}/></DukjilProvider>;
}
