"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FanAction } from "@/components/fan-ui/fan-action";
import { FanDialog } from "@/components/fan-ui/fan-dialog";
import { useReadingCopy } from "@/features/chemi/i18n/reading-ui";
import { creatorName } from "@/features/fanpage/domain/creator-names";
import type { AppLocale } from "@/i18n/locales";
import { creatorChoiceHref, creators, type ChoiceContent, type CreatorChoice } from "./creator-choice";
import styles from "./reading-creator-picker.module.css";

export type CreatorChoiceLabels = { todayFortune: string; favorite: string; close: string };

/**
 * 최애 고르기. 1024+ 는 가운데 모달, 1024 미만은 바닥 시트(`FanDialog responsive`)로 뜬다.
 * 고르면 `?c=` 가 붙은 풀이 주소로 바로 이동한다(`onChoose` 를 주면 이동 없이 값만 넘긴다).
 */
export function CreatorChoiceDialog({ open, onOpenChange, content, locale, onChoose, trackHistory, labels }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  content: ChoiceContent;
  locale: AppLocale | string;
  onChoose?: (creator: CreatorChoice) => void;
  /** 사용자가 눌러 연 창은 뒤로 가기로 닫힌다(기본). 주소로 바로 들어와 저절로 뜬 창은 false. */
  trackHistory?: boolean;
  /** 읽기 사전 밖(케미 목록)에서 열 때 그 언어의 낱말을 직접 준다. */
  labels?: CreatorChoiceLabels;
}) {
  const text = useReadingCopy();
  // 고르면 창이 닫혔다 다시 열리지 않는다: 같은 창에서 제목이 고른 최애 이름으로 바뀌고 고른 줄만 남은 채 풀이로 이어진다.
  const [picked, setPicked] = useState<CreatorChoice | null>(null);
  const word = (key: keyof CreatorChoiceLabels) => labels?.[key] ?? text(key);
  return (
    <FanDialog
      responsive
      size="sm"
      open={open}
      onOpenChange={onOpenChange}
      trackHistory={trackHistory}
      title={picked ? creatorName(picked, locale as AppLocale) : word(content === "fortune" ? "todayFortune" : "favorite")}
      closeLabel={word("close")}
    >
      <div className={styles.list} data-reading-picker={content}>
        {creators.filter((creator) => !picked || creator === picked).map((creator) => (
          <FanAction
            key={creator}
            variant="neutral"
            fullWidth
            aria-current={picked === creator || undefined}
            {...(onChoose
              ? { onClick: () => { setPicked(creator); onChoose(creator); } }
              : { href: creatorChoiceHref(content, locale, creator), onClick: () => setPicked(creator) })}
          >
            <img src={`/chemi/grow/face-${creator}-v1.webp`} width={40} height={40} alt="" />
            {creatorName(creator, locale as AppLocale)}
          </FanAction>
        ))}
      </div>
    </FanDialog>
  );
}

/**
 * 주소에 최애가 없을 때 풀이 화면 자리에 뜨는 고르기 창. 닫으면 케미 목록으로 돌아간다.
 * 케미 목록·배너에서 누른 경우는 목록 위에서 같은 창이 바로 뜨므로 이 화면을 거치지 않는다.
 */
export function ReadingCreatorPicker({ content, locale, onChoose }: {
  content: ChoiceContent;
  locale: AppLocale;
  onChoose?: (creator: CreatorChoice) => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  return (
    <CreatorChoiceDialog
      open={open}
      content={content}
      locale={locale}
      onChoose={onChoose}
      trackHistory={false}
      onOpenChange={(next) => {
        if (next) return;
        setOpen(false);
        router.replace(`/chemi?locale=${locale}`);
      }}
    />
  );
}
