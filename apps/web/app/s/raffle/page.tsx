import { RaffleContent } from './content';
import { notFound } from 'next/navigation';
import { FanAppFrame } from '@/components/fan-shell/fan-app-shell';
import { FanContentContainer } from '@/components/fan-shell/fan-content-container';
import { parseAppLocale } from '@/i18n/locales';
import { signupRaffleText } from '@/i18n/catalogs/signup-raffle';
import { localSignupEnabled } from '@/server/signup-event/local';
import { raffleInviteCode, rafflePolicySchema } from '@/features/benefit/domain/signup-event';
import type { RafflePreview } from './participation';
import { createSignupRaffleDatabase, readRaffleInviterName } from '@/server/signup-event/database';
import { raffleDescription, raffleSearchMetadata, raffleStructuredData } from '@/seo/raffle';
import { StructuredDataScript } from '@/seo/structured-data-script';
import styles from './raffle.module.css';
export const dynamic = 'force-dynamic';
type Props = { searchParams: Promise<{ locale?: string | string[]; preview?: string | string[]; invite?: string | string[] }> };
export async function generateMetadata({ searchParams }: Props) {
  const query = await searchParams;
  const locale = parseAppLocale(query.locale);
  return { ...raffleSearchMetadata(query, locale), openGraph: { images: [{ url: '/images/raffle/share.png', width: 1200, height: 630 }] }, twitter: { card: 'summary_large_image' as const, images: ['/images/raffle/share.png'] }, title: signupRaffleText(locale, 'title'), description: raffleDescription(locale, Date.now()) };
}
async function inviterNameOf(code: string) {
  try { return await readRaffleInviterName(createSignupRaffleDatabase(), code) ?? undefined; } catch { return undefined; }
}
const previews = ['in', 'entered', 'passport', 'done', 'error', 'won', 'lost'] as const;
export default async function RafflePage({ searchParams }: Props) {
  if (!localSignupEnabled()) notFound();
  const query = await searchParams;
  const locale = parseAppLocale(query.locale);
  const now = Date.now();
  const closesAt = Date.parse(rafflePolicySchema.parse({}).closesAt);
  // 개발 서버에서만: 상태별 화면 확인용(?preview=in|entered|passport|done|error|closed|won|lost). won·lost는 추첨 뒤 결과 팝업. 운영 빌드에서는 무시한다.
  const requested = process.env.NODE_ENV === 'production' ? undefined : query.preview;
  const preview = previews.find(value => value === requested) as RafflePreview;
  const closed = now > closesAt || requested === 'closed' || preview === 'won' || preview === 'lost';
  const invite = raffleInviteCode(query.invite);
  // 초대 링크로 들어온 친구: 초대한 사람의 닉네임(못 읽으면 일반 문구). 마감 뒤에는 묻지 않는다
  const inviterName = invite && !closed ? await inviterNameOf(invite) : undefined;
  return <FanAppFrame locale={locale} currentPath="/s/raffle" mainId="raffle-main">
    <StructuredDataScript id="raffle-structured-data" data={raffleStructuredData(locale, now)} />
    <div className={styles.stage}>
      <FanContentContainer as="main" id="raffle-main" className={styles.column}>
        <RaffleContent locale={locale} closesAt={closesAt} now={now} closed={closed} preview={preview} invite={invite} inviterName={inviterName} />
      </FanContentContainer>
    </div>
  </FanAppFrame>;
}
