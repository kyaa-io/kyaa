import { RaffleContent } from './content';
import { notFound } from 'next/navigation';
import { FanAppFrame } from '@/components/fan-shell/fan-app-shell';
import { FanContentContainer } from '@/components/fan-shell/fan-content-container';
import { parseAppLocale } from '@/i18n/locales';
import { signupRaffleText } from '@/i18n/catalogs/signup-raffle';
import { localSignupEnabled } from '@/server/signup-event/local';
import { raffleInviteCode, rafflePolicySchema, raffleStage } from '@/features/benefit/domain/signup-event';
import type { RafflePreview } from './participation';
import { createSignupRaffleDatabase, readRaffleInviterName, readSignupRaffleDraw } from '@/server/signup-event/database';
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
/** 발표 뒤 추첨이 저장돼 있는지(당첨자 정보는 넘기지 않는다). 못 읽으면 undefined. */
async function drawStored() {
  try { return !!await readSignupRaffleDraw(createSignupRaffleDatabase()); } catch { return undefined; }
}
const previews = ['in', 'entered', 'passport', 'done', 'error', 'won', 'lost', 'waiting'] as const;
export default async function RafflePage({ searchParams }: Props) {
  if (!localSignupEnabled()) notFound();
  const query = await searchParams;
  const locale = parseAppLocale(query.locale);
  const now = Date.now();
  const policy = rafflePolicySchema.parse({});
  const closesAt = Date.parse(policy.closesAt), announcesAt = Date.parse(policy.announcesAt);
  const stage = raffleStage(now, policy);
  // 개발 서버에서만: 상태별 화면 확인용(?preview=in|entered|passport|done|error|waiting|closed|won|lost). waiting은 마감 뒤 발표 전(기다림), closed·won·lost는 발표 뒤. won·lost는 결과 팝업. 운영 빌드에서는 무시한다.
  const requested = process.env.NODE_ENV === 'production' ? undefined : query.preview;
  const preview = previews.find(value => value === requested) as RafflePreview;
  const closed = stage !== 'open' || requested === 'closed' || preview === 'won' || preview === 'lost' || preview === 'waiting';
  const announced = preview === 'waiting' ? false : stage === 'announced' || requested === 'closed' || preview === 'won' || preview === 'lost';
  const invite = raffleInviteCode(query.invite);
  // 초대 링크로 들어온 친구: 초대한 사람의 닉네임(못 읽으면 일반 문구). 마감 뒤에는 묻지 않는다
  const inviterName = invite && !closed ? await inviterNameOf(invite) : undefined;
  const drawn = announced ? await drawStored() : undefined;
  return <FanAppFrame locale={locale} currentPath="/s/raffle" mainId="raffle-main">
    <StructuredDataScript id="raffle-structured-data" data={raffleStructuredData(locale, now)} />
    <div className={styles.stage}>
      <FanContentContainer as="main" id="raffle-main" className={styles.column}>
        <RaffleContent locale={locale} closesAt={closesAt} announcesAt={announcesAt} announced={announced} drawn={drawn} luckyDrawOpen={policy.luckyDrawOpen} now={now} closed={closed} preview={preview} invite={invite} inviterName={inviterName} />
      </FanContentContainer>
    </div>
  </FanAppFrame>;
}
