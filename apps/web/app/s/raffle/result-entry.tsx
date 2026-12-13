'use client';
import { useState } from 'react';
import type { AppLocale } from '@/i18n/locales';
import { raffleAftercareText } from '@/i18n/catalogs/raffle-aftercare';
import { FanAction } from '@/components/fan-ui/fan-action';
import { FanDisplay } from '@/components/fan-ui/fan-display';
import { RaffleResultCapsule, type RaffleCapsuleResult } from '@/features/capsule-machine/raffle-result-capsule';
import styles from './raffle.module.css';

/** 발표 시각 뒤, 서버에 저장된 추첨이 있을 때 응모자에게만: 마감 줄 + 결과 확인(발표 뒤 이 페이지의 primary 하나).
 * 누르면 캡슐 기계가 서버 결과를 꺼낸다. 미당첨이면 대화상자의 다음 행동은 럭키드로우(열려 있을 때) 또는 최애 고르기. */
export function RaffleResultEntry({ locale, result, luckyDrawOpen }: { locale: AppLocale; result: RaffleCapsuleResult; luckyDrawOpen: boolean }) {
  const [open, setOpen] = useState(false);
  const t = (key: Parameters<typeof raffleAftercareText>[1], values?: Record<string, string | number>) => raffleAftercareText(locale, key, values);
  const labels = { title: t('resultTitle'), won: t('resultWon', { usd: result.state === 'won' ? result.usd : 0 }), lost: t('resultLost'), thanks: '', claim: t('resultClaim'), claimCta: t('resultClaimCta') };
  // 수령 안내 = 같은 페이지의 응모 및 당첨 안내(가입 이메일 연락·지급 방식)
  const claim = () => document.getElementById('raffle-notice')?.scrollIntoView({ block: 'start' });
  const next = luckyDrawOpen ? { label: t('luckyEnter'), href: `/benefits?locale=${locale}` } : { label: t('pickBias'), href: `/passports?locale=${locale}` };
  return <div className={styles.enterClosed} data-state="drawn">
    <FanDisplay role="strong" as="p" className={styles.muted} optical>{t('ended')}</FanDisplay>
    <div className={styles.enterCta}><FanAction type="button" variant="primary" fullWidth onClick={() => setOpen(true)}>{t('check')}</FanAction></div>
    <RaffleResultCapsule open={open} onOpenChange={setOpen} result={result} locale={locale} labels={labels} onClaim={claim} next={next} />
  </div>;
}
