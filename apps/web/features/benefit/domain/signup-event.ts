import { z } from 'zod';
export const signupEvent = {
  id: 'kyaa-raffle-202611', name: 'KYAA 래플', href: '/s/raffle',
  prizes: [{ usd: 100, quantity: 1 }, { usd: 50, quantity: 2 }, { usd: 25, quantity: 4 }, { usd: 10, quantity: 10 }],
} as const;
const timeZone = z.string().refine(value => { try { new Intl.DateTimeFormat('en', { timeZone: value }); return true; } catch { return false; } });
export const rafflePolicySchema = z.object({
  startsAt: z.iso.datetime({ offset: true }).default('2026-11-10T15:00:00.000Z'),
  closesAt: z.iso.datetime({ offset: true }).default('2026-12-13T23:59:59.999+09:00'),
  // announcesAt: 공식 규칙의 결과 발표 시각(추첨은 12/15, 발표는 12/18). 이 시각 전에는 저장된 추첨이 있어도 결과를 알리지 않는다(RAFFLE-AFTERCARE-1129 D1).
  // aftercareEndsAt: 홈 배너의 결과 발표 문구를 내리는 시각(발표 뒤 7일).
  announcesAt: z.iso.datetime({ offset: true }).default('2026-12-18T20:00:00.000+09:00'),
  aftercareEndsAt: z.iso.datetime({ offset: true }).default('2026-12-25T23:59:59.999+09:00'),
  // luckyDrawOpen: 운영 럭키드로우 1회차가 열렸는지(D3, 미정). 닫혀 있으면 미당첨 결과의 다음 행동은 '최애 고르기'.
  luckyDrawOpen: z.boolean().default(false),
  timeZone: timeZone.default('Asia/Seoul'),
  // passport·community: Fan Passport 받기·커뮤니티 가입은 추첨 자격이 아니라 각각 한 번 +1(사용자 결정 2026-11-13, 응모만 필수).
  // referral: 내 초대 링크로 가입하고 응모한 친구 한 명당(사용자 결정 2026-11-13). 댓글·출석과 달리 하루 상한이 없고 친구마다 한 번이다.
  weights: z.object({ comment: z.number().int().nonnegative().default(1), attendance: z.number().int().nonnegative().default(1), referral: z.number().int().nonnegative().default(3), passport: z.number().int().nonnegative().default(1), community: z.number().int().nonnegative().default(1) }).default({ comment: 1, attendance: 1, referral: 3, passport: 1, community: 1 }),
  dailyCaps: z.object({ comment: z.number().int().nonnegative().nullable(), attendance: z.number().int().nonnegative().nullable() }).default({ comment: 3, attendance: 3 }),
}).refine(value => Date.parse(value.startsAt) <= Date.parse(value.closesAt) && Date.parse(value.closesAt) <= Date.parse(value.announcesAt) && Date.parse(value.announcesAt) <= Date.parse(value.aftercareEndsAt));
export type RafflePolicy = z.infer<typeof rafflePolicySchema>;
export function inRaffleWindow(time: string, policy: RafflePolicy): boolean {
  return Date.parse(time) >= Date.parse(policy.startsAt) && Date.parse(time) <= Date.parse(policy.closesAt);
}
/** 래플의 세 구간: 응모 중 → 마감 뒤 발표 전(기다림) → 발표 뒤. 마감과 발표 시각이 경계다. */
export type RaffleStage = 'open' | 'waiting' | 'announced';
export function raffleStage(time: number, policy: Pick<RafflePolicy, 'closesAt' | 'announcesAt'>): RaffleStage {
  if (time <= Date.parse(policy.closesAt)) return 'open';
  return time < Date.parse(policy.announcesAt) ? 'waiting' : 'announced';
}
/** 친구 초대 코드(기존 친구 초대의 24자리 코드). 공유 주소 `/s/raffle?invite=<코드>`로 오간다. */
export const raffleInviteCodePattern = /^[A-F0-9]{24}$/;
export function raffleInviteCode(value: unknown): string | undefined {
  const code = typeof value === 'string' ? value.trim().toUpperCase() : '';
  return raffleInviteCodePattern.test(code) ? code : undefined;
}
/** 내 초대 코드가 붙은 공유 주소. 코드가 없으면(비로그인) 일반 공유 주소. */
export function raffleShareHref(code?: string) {
  const query = new URLSearchParams({ utm_source: 'share', utm_medium: 'referral', utm_campaign: signupEvent.id, utm_content: 'content.share' });
  const invite = raffleInviteCode(code);
  if (invite) query.set('invite', invite);
  return `${signupEvent.href}?${query}`;
}
/** Incoming SNS links share one destination; only the public channel varies. */
export function raffleChannelHref(channel: 'instagram' | 'facebook' | 'threads') {
  return `${signupEvent.href}?utm_source=${channel}&utm_medium=social&utm_campaign=${signupEvent.id}&utm_content=content.social`;
}
