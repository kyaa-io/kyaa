import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { MyScreen } from './my-screen';
import { GroupsReleaseProvider } from '@/features/groups/ui/groups-release';

const slot = (slotNo: number, kind: string, state: 'filled' | 'empty') => ({ slotNo, kind, state, stampId: null, clearedAt: null });
const roadmap = (passportId: string, filled: number) => ({
  passportId, celebrityId: '20000000-0000-4000-8000-000000000001', hearts: 0,
  pages: [{ pageNo: 1, filled, claimable: false, claimed: false, locked: false, lockedReason: null,
    slots: ['quiz', 'checkin', 'post', 'comment', 'share', 'invite', 'subscription', 'steady_checkin', 'proof'].map((kind, index) => slot(index + 1, kind, index < filled ? 'filled' : 'empty')) }],
});
const stage = (key: string, tier: string, subdivision: number, rank: number, minimumScore: number) => ({ key, tier, subdivision, rank, minimumScore });
const data = vi.hoisted(() => ({
  wallet: { points: 375, hearts: 4, tickets: 9, pointCost: 100 } as Record<string, number>,
  rewards: [] as unknown[],
  gifts: undefined as undefined | { unreadCount: number; singleUnreadId: string | null },
  summary: null as unknown,
  onlyFirstPassport: false,
}));
const passportA = '10000000-0000-4000-8000-000000000001';
const passportB = '10000000-0000-4000-8000-000000000002';
const giftId = '50000000-0000-4000-8000-000000000001';
const reward = (id: string) => ({ rewardResultId: id, winnerId: null, benefitId: '30000000-0000-4000-8000-000000000001', title: '선물', campaignId: '40000000-0000-4000-8000-000000000001', result: 'not_selected', method: null, status: 'not_selected', enteredTickets: 1, recipientRequired: false, updatedAt: '2026-11-05T00:00:00.000Z', benefitHref: '/benefits/30000000-0000-4000-8000-000000000001' });
const makeSummary = () => {
 const summary = {
  profile: { nickname: '별빛' },
  creators: [
    { celebrity: { slug: 'nchive', name: '엔카이브', image: '/nchive.jpg', isPublic: true }, relationship: 'passport', passport: { id: passportA, tier: 'Silver', score: 15, remainingToNextTier: 35, stageProgress: { policyVersion: 3, current: stage('silver-1', 'Silver', 1, 2, 0), next: stage('silver-2', 'Silver', 2, 3, 0), remaining: 3, progressPercent: 0, unit: "stamps" as const } }, ticketBalance: 12, firstReaction: null },
    { celebrity: { slug: 'second', name: '두번째', image: '/second.jpg', isPublic: true }, relationship: 'passport', passport: { id: passportB, tier: 'Bronze', score: 3, remainingToNextTier: 7, stageProgress: { policyVersion: 3, current: stage('bronze-1', 'Bronze', 1, 1, 0), next: stage('silver-1', 'Silver', 1, 2, 0), remaining: 1, progressPercent: 66, unit: "stamps" as const } }, ticketBalance: 0, firstReaction: null },
    { celebrity: { slug: 'unverified', name: '미인증 최애', image: '/u.jpg', isPublic: true }, relationship: 'first_reaction_only', passport: null, ticketBalance: 0, firstReaction: null },
  ],
  live: { upcoming: [], history: [] },
  rewards: { items: data.rewards, entries: 0, availableCount: 0 },
  collection: { recent: [], stampCount: 0, passportCount: 2, collectibleCount: 0 },
  unreadNotificationCount: 0,
  ...(data.gifts ? { gifts: data.gifts } : {}),
 };
 return data.onlyFirstPassport ? { ...summary, creators: summary.creators.slice(0, 1) } : summary;
};
vi.mock('@/features/auth/client/cognito-auth', () => ({ useByUsAuth: () => ({ ready: true, authenticated: true, user: { id: 'owner-a' } }) }));
vi.mock('@/components/byus-session-provider', () => ({ useByUsSession: () => ({ ready: true }) }));
vi.mock('@/components/fan-ui/use-owned-fan-resource', () => ({ useOwnedFanResource: () => ({ state: { status: 'ready', data: makeSummary() }, retry: vi.fn() }) }));
vi.mock('@/features/profile/ui/use-avatar', () => ({ useAvatar: () => ({ state: { status: 'loading' } }) }));
vi.mock('@/features/community-stamps/ui/use-community-stamps', () => ({ useCommunityStamps: () => ({ state: { status: 'ready', data: { stamps: [{ id: 'stamp-a', kind: 'welcome', celebritySlug: null, issuedAt: '2026-11-02T00:00:00Z', mint: { status: 'queued', txHash: null, tokenId: null } }] } }, retry: vi.fn() }) }));
vi.mock('@/features/dukjil/ui/dukjil-provider', () => ({ DukjilProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>, useDukjil: () => ({ status: 'on' }) }));
vi.mock('@/features/group-wallet/ui/wallet-screen', () => ({ WalletExchangeDialog: ({ open }: { open: boolean }) => open ? <div role="dialog" aria-label="교환" /> : null }));
vi.mock('@/features/groups/ui/use-group-resource', () => ({
  useGroupRequest: () => ({ ready: true, authenticated: true, ownerKey: 'owner-a' }),
  GROUP_WALLET_CHANGED_EVENT: 'kyaa:wallet-changed',
  useGroupResource: (url: string | null) => {
    const base = { loading: false, error: null, retry: vi.fn() };
    if (!url) return { ...base, data: undefined };
    if (url.includes(`/passports/${passportA}/roadmap`)) return { ...base, data: roadmap(passportA, 3) };
    if (url.includes(`/passports/${passportB}/roadmap`)) return { ...base, data: roadmap(passportB, 1) };
    if (url.startsWith('/api/me/dukjil/today')) return { ...base, data: { kstDate: '2026-11-07', policyActive: true, totalPoints: 0, actions: {}, attendance: { attendedToday: true, streak: url.includes('nchive') ? 3 : 0, nextBonusIn: null }, hasPassport: true } };
    return { ...base, data: data.wallet };
  },
}));
vi.mock('@/components/fan-shell/fan-app-shell', () => ({ FanAppFrame: ({ children }: { children: React.ReactNode }) => <div>{children}</div>, FanContentContainer: ({ children }: { children: React.ReactNode }) => <main>{children}</main> }));

const renderMy = (locale: 'ko' | 'en' | 'ru' | 'ja' = 'ko') => render(<GroupsReleaseProvider enabled><MyScreen locale={locale} /></GroupsReleaseProvider>);
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
beforeEach(() => { window.localStorage.clear(); data.wallet = { points: 375, hearts: 4, tickets: 9, pointCost: 100 }; data.rewards = []; data.gifts = undefined; data.onlyFirstPassport = false; });

it('keeps the selected tier in the passport', () => {
  renderMy();
  const name = screen.getByRole('heading', { level: 1, name: '별빛님' });
  expect(within(name.parentElement as HTMLElement).queryByText(/실버|Silver/)).toBeNull();
});

it('shows points without repeating passport stamps and tier', () => {
  const { container } = renderMy();
  const stats = container.querySelector('[data-block="my-stats"]') as HTMLElement;
  const name = screen.getByRole('heading', { level: 1, name: '별빛님' });
  const passport = screen.getByRole('heading', { name: '내 패스포트' });
  expect(before(name, stats)).toBe(true);
  expect(before(stats, passport)).toBe(true);
  const value = (label: string) => within(stats).getByText(label).closest('div')!.querySelector('dd')!.textContent;
  expect(value('마일리지')).toBe('375');
  expect(within(stats).queryByText('스탬프')).toBeNull();
  expect(within(stats).queryByText('등급')).toBeNull();
});

it('orders the screen profile, notice, passport, shortcuts and shows stamps in one place', () => {
  data.gifts = { unreadCount: 1, singleUnreadId: giftId };
  renderMy();
  const name = screen.getByRole('heading', { level: 1, name: '별빛님' });
  const notice = screen.getByRole('heading', { name: '당첨 선물이 도착했어요' });
  const passport = screen.getByRole('heading', { name: '내 패스포트' });
  const shortcuts = screen.getByRole('heading', { name: '바로가기' });
  expect(screen.queryByRole('heading', { name: '내 최애' })).toBeNull();
  [name, notice, passport, shortcuts].reduce((previous, current) => { expect(before(previous, current)).toBe(true); return current; });
  expect(screen.queryByRole('heading', { name: '함께 모은 스탬프' })).toBeNull();
  expect(screen.queryByText('미인증 최애')).toBeNull();
});

it('ends the screen with the logout row after the shortcuts', () => {
  renderMy();
  const shortcuts = screen.getByRole('heading', { name: '바로가기' });
  const logout = screen.getByRole('button', { name: '로그아웃' });
  expect(before(shortcuts, logout)).toBe(true);
  expect(screen.queryByRole('dialog', { name: '로그아웃' })).toBeNull();
});

it('shows stamp progress and the next tier with earned stamps in colour and the rest locked', () => {
  renderMy();
  const card = screen.getByRole('region', { name: '내 패스포트' });
  expect(within(card).getByText('이번 쪽 3/9')).toBeInTheDocument();
  expect(within(card).getByRole('progressbar', { name: '패스포트 이번 쪽 스탬프 3/9칸' })).toHaveAttribute('aria-valuenow', '3');
  expect(within(card).getByRole('progressbar', { name: '패스포트 이번 쪽 스탬프 3/9칸' })).toHaveAttribute('aria-valuemax', '9');
  expect(within(card).getByText('실버 Ⅱ까지 스탬프 3개')).toBeInTheDocument();
  // 다음 단계는 남은 도장 수만큼 빈 칸이다(0% 진행이라 전부 비어 있다).
  expect(within(card).getByRole('progressbar', { name: '실버 Ⅱ까지 스탬프 3개' })).toHaveAttribute('aria-valuemax', '3');
  expect(within(card).getByRole('progressbar', { name: '실버 Ⅱ까지 스탬프 3개' })).toHaveAttribute('aria-valuenow', '0');
  expect(within(card).getAllByRole('listitem').filter(item => item.getAttribute('data-state') === 'filled')).toHaveLength(3);
  expect(within(card).getAllByRole('listitem').filter(item => item.getAttribute('data-state') === 'empty')).toHaveLength(6);
  expect(within(card).getByLabelText('출석, 찍힘')).toBeInTheDocument();
  expect(within(card).getAllByLabelText(/아직 안 찍힘/)).toHaveLength(6);
  expect(within(card).getByRole('link', { name: '자세히 보기' })).toHaveAttribute('href', '/passports?locale=ko');
  expect(within(card).getByRole('link', { name: / · 자세히 보기$/ })).toHaveAttribute('href', `/passports/${passportA}?locale=ko`);
  expect(card.textContent).not.toMatch(/가입기념/);
  // 작은 여권 그림에도 받은 스탬프가 찍혀 있다.
  expect(card.querySelectorAll('[data-passport-slot]')).toHaveLength(3);
});

it('puts the mileage in the profile row under the name, outside any card', () => {
  const { container } = renderMy();
  const stats = container.querySelector('[data-block="my-stats"]') as HTMLElement;
  const name = screen.getByRole('heading', { level: 1, name: '별빛님' });
  expect(name.parentElement).toContainElement(stats);
  expect(stats.closest('[data-fan-surface-card]')).toBeNull();
});

it('switches the passport card to the other favorite from the menu under the passport', async () => {
  renderMy();
  const card = screen.getByRole('region', { name: '내 패스포트' });
  expect(within(card).queryByRole('button', { name: /^이 카드 크리에이터 바꾸기/ })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /미인증 최애/ })).toBeNull();
  fireEvent.click(within(card).getByRole('button', { name: /^이 카드 크리에이터 바꾸기/ }));
  fireEvent.click(await screen.findByRole('menuitemradio', { name: '두번째' }));
  expect(within(card).getByText('이번 쪽 1/9')).toBeInTheDocument();
  expect(within(card).getByText('실버까지 스탬프 1개')).toBeInTheDocument();
});

it('keeps one passport switcher: arrows, position and the creator menu stay together outside the title row', () => {
  renderMy();
  const card = screen.getByRole('region', { name: '내 패스포트' });
  const menu = within(card).getByRole('button', { name: /^이 카드 크리에이터 바꾸기/ });
  const switcher = card.querySelector('[data-passport-switcher]') as HTMLElement;
  expect(switcher).toContainElement(menu);
  expect(card.querySelector('header')).not.toContainElement(menu);
  expect(within(switcher).getByText('1 / 2')).toBeInTheDocument();
  fireEvent.click(within(switcher).getAllByRole('button', { name: '두번째 · 내 패스포트' })[1]!);
  expect(within(card).getByText('이번 쪽 1/9')).toBeInTheDocument();
  expect(within(switcher).getByText('2 / 2')).toBeInTheDocument();
  expect(within(card).getByRole('button', { name: '이 카드 크리에이터 바꾸기: 두번째' })).toBeInTheDocument();
});

it('wraps around: with two passports both arrows lead to the other one', () => {
  renderMy();
  const card = screen.getByRole('region', { name: '내 패스포트' });
  const arrows = within(card).getAllByRole('button', { name: '두번째 · 내 패스포트' });
  expect(arrows).toHaveLength(2);
  fireEvent.click(arrows[0]!);
  expect(within(card).getByText('2 / 2')).toBeInTheDocument();
  expect(within(card).getAllByRole('button', { name: '엔카이브 · 내 패스포트' })).toHaveLength(2);
});

it('hides the favorite menu when only one passport exists', () => {
  data.onlyFirstPassport = true;
  renderMy();
  const card = screen.getByRole('region', { name: '내 패스포트' });
  expect(within(card).queryByRole('button', { name: /^이 카드 크리에이터 바꾸기/ })).toBeNull();
  expect(card.querySelector('[data-passport-switcher]')).toBeNull();
  expect(within(card).queryByRole('button', { name: / · 내 패스포트$/ })).toBeNull();
  expect(within(card).getByRole('link', { name: '자세히 보기' })).toHaveAttribute('href', `/passports/${passportA}?locale=ko`);
});

it('does not duplicate the wallet on MY', () => {
  renderMy();
  expect(screen.queryByRole('heading', { name: '내 지갑' })).toBeNull();
  expect(document.querySelector('[data-wallet-card="my"]')).toBeNull();
  expect(document.querySelectorAll('[data-wallet-part="hearts"]')).toHaveLength(1);
});

it('shows the gift notice from the server count: one gift opens it directly, several open the list, none shows nothing', () => {
  data.gifts = { unreadCount: 1, singleUnreadId: giftId };
  const one = renderMy();
  expect(screen.getByRole('link', { name: '선물 열어보기' })).toHaveAttribute('href', `/my/gifts/${giftId}?locale=ko`);
  one.unmount();
  data.gifts = { unreadCount: 2, singleUnreadId: null };
  const several = renderMy();
  expect(screen.getByRole('link', { name: '선물 열어보기' })).toHaveAttribute('href', '/my/gifts?locale=ko');
  several.unmount();
  data.gifts = { unreadCount: 0, singleUnreadId: null };
  renderMy();
  expect(screen.queryByRole('heading', { name: '당첨 선물이 도착했어요' })).toBeNull();
});

it('does not mark a gift read by following the notice link or by opening the list, and ignores the old browser record', () => {
  window.localStorage.setItem('kyaa:my:raffle-results-seen:owner-a', JSON.stringify([giftId]));
  data.gifts = { unreadCount: 1, singleUnreadId: giftId };
  const first = renderMy();
  fireEvent.click(screen.getByRole('link', { name: '선물 열어보기' }));
  expect(screen.getByRole('heading', { name: '당첨 선물이 도착했어요' })).toBeInTheDocument();
  first.unmount();
  renderMy();
  expect(screen.getByRole('heading', { name: '당첨 선물이 도착했어요' })).toBeInTheDocument();
  expect(window.localStorage.getItem('kyaa:my:raffle-results-seen:owner-a')).toBeNull();
});

it('lights the gift link only while something is unread and names the count', () => {
  data.gifts = { unreadCount: 0, singleUnreadId: null };
  const none = renderMy();
  const plain = screen.getAllByRole('link', { name: '선물' });
  expect(plain.map(link => link.getAttribute('href'))).toEqual(['/my/gifts?locale=ko', '/my/gifts?locale=ko']);
  expect(document.querySelector('[data-gift-glow]')).toBeNull();
  none.unmount();
  data.gifts = { unreadCount: 2, singleUnreadId: null };
  renderMy();
  const lit = screen.getByRole('link', { name: '선물, 안 읽은 선물 2개' });
  expect(lit.querySelector('[data-gift-glow]')).not.toBeNull();
  expect(lit.compareDocumentPosition(screen.getByRole('link', { name: '알림' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

it('shows no notice when there is no gift', () => {
  renderMy();
  expect(screen.queryByRole('heading', { name: '당첨 선물이 도착했어요' })).toBeNull();
});

it('puts every shortcut in one grid', () => {
  renderMy();
  const grid = screen.getByRole('navigation', { name: '바로가기' });
  expect(within(grid).getAllByRole('link').map(link => link.textContent)).toEqual(['내 최애', '활동 내역', '내 응모 내역', '선물', '예약한 LIVE', '신청 내역', '친구와 메시지', '접수한 신고', '문의 내역']);
  expect(within(grid).getByRole('link', { name: '내 응모 내역' })).toHaveAttribute('href', '/my/raffles?locale=ko');
  expect(within(grid).getByRole('link', { name: '내 최애' })).toHaveAttribute('href', '/celebrities?locale=ko');
  expect(grid.querySelectorAll('img[src^="/images/my/shortcuts/"]')).toHaveLength(10);
  // 로그아웃은 같은 목록의 마지막 칸이고, 따로 놓인 로그아웃 줄은 없다.
  const logout = within(grid).getByRole('button', { name: '로그아웃' });
  expect(logout.querySelector('img')).toHaveAttribute('src', '/images/my/shortcuts/logout.webp');
  expect(grid.lastElementChild).toBe(logout);
  expect(screen.getAllByRole('button', { name: '로그아웃' })).toHaveLength(1);
});

