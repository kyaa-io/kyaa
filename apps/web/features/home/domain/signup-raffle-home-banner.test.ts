import { expect, it } from 'vitest';
import { signupRaffleText } from '@/i18n/catalogs/signup-raffle';
import { APP_LOCALES } from '@/i18n/locales';
import { homeBannerSchema, localizedBannerHref } from './home-banner';
import { signupRaffleBannerAt, signupRaffleHomeBanner } from './signup-raffle-home-banner';
it('provides registrable responsive data and preserves campaign attribution in every locale', () => {
  for (const locale of APP_LOCALES) {
    const banner = homeBannerSchema.parse(signupRaffleHomeBanner(locale));
    const href = new URL(localizedBannerHref(banner.href, locale), 'https://kyaa.io');
    expect(href.pathname).toBe('/s/raffle');
    expect(href.searchParams.get('utm_campaign')).toBe('signup_raffle');
    expect(href.searchParams.get('locale')).toBe(locale);
    expect(banner.title).toBe(signupRaffleText(locale, 'homeBannerTitle'));
    expect(banner.title).not.toBe(signupRaffleText(locale, 'title'));
    expect(banner.description).toContain('US$400');
    expect(banner.mobileImage?.url).toBe('/images/signup-raffle/home-c.webp');
  }
});

it('keeps the registered banner while entries are open, then switches only the words by date and takes it down a week after the announcement', () => {
  for (const locale of APP_LOCALES) {
    const open = homeBannerSchema.parse(signupRaffleHomeBanner(locale));
    const at = (time: string) => signupRaffleBannerAt(open, locale, Date.parse(time));
    expect(at('2026-12-13T23:59:59+09:00')).toEqual(open);
    const waiting = at('2026-12-14T00:00:00+09:00')!;
    expect(waiting.aftercare).toBe(true);
    expect(waiting.ctaLabel).not.toBe(open.ctaLabel);
    expect(waiting.description).toContain('US$400');
    expect(waiting.description).not.toBe(open.description);
    expect(waiting.desktopImage).toEqual(open.desktopImage);
    expect(waiting.href).toBe(open.href);
    expect(homeBannerSchema.safeParse(waiting).success).toBe(true);
    const announced = at('2026-12-18T20:00:00+09:00')!;
    expect(announced.ctaLabel).not.toBe(waiting.ctaLabel);
    expect(at('2026-12-26T00:00:00+09:00')).toBeNull();
  }
  const ko = (time: string) => signupRaffleBannerAt(homeBannerSchema.parse(signupRaffleHomeBanner('ko')), 'ko', Date.parse(time))!;
  expect(ko('2026-12-14T09:00:00+09:00')).toMatchObject({ description: 'US$400 · 17명 · 응모 마감', ctaLabel: '결과 발표 12월 18일' });
  expect(ko('2026-12-18T20:00:00+09:00')).toMatchObject({ description: 'US$400 · 17명 · 결과 발표', ctaLabel: '결과 확인' });
  const other = { ...homeBannerSchema.parse(signupRaffleHomeBanner('ko')), id: '00000000-0000-4000-8000-000000000001', href: '/follow' };
  expect(signupRaffleBannerAt(other, 'ko', Date.parse('2027-01-01T00:00:00+09:00'))).toBe(other);
});

it('writes the announcement date as a short number in Mongolian so the button label stays one line', () => {
  const mn = signupRaffleBannerAt(homeBannerSchema.parse(signupRaffleHomeBanner('mn')), 'mn', Date.parse('2026-12-14T09:00:00+09:00'))!;
  expect(mn.ctaLabel).toBe('Үр дүн 12-р сарын 18');
});
