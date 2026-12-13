import type { AppLocale } from "@/i18n/locales";
import { signupRaffleText } from "@/i18n/catalogs/signup-raffle";
import { raffleAftercareText, raffleAnnounceDate } from "@/i18n/catalogs/raffle-aftercare";
import { rafflePolicySchema, raffleStage } from "@/features/benefit/domain/signup-event";
import type { HomeBanner } from "./home-banner";

export const SIGNUP_RAFFLE_BANNER_ID = "ee9bdc92-a049-4f81-ab42-751f734af1ce";
export function signupRaffleHomeBanner(locale: AppLocale): HomeBanner {
  const text = (key: Parameters<typeof signupRaffleText>[1]) => signupRaffleText(locale, key);
  return {
    id: SIGNUP_RAFFLE_BANNER_ID, kind: "announcement", celebrityId: null, category: "event", placement: "home",
    title: text("homeBannerTitle"), description: `US$400 · ${text("winners")} · ${text("deadline")}`,
    ctaLabel: text("enter"), href: "/s/raffle?utm_source=kyaa&utm_medium=home_banner&utm_campaign=signup_raffle", alt: text("homeBannerArt"),
    desktopImage: { id: "052ea25c-b933-4d66-8d73-f8233349086d", url: "/images/signup-raffle/home-c.webp", width: 1536, height: 1024, mimeType: "image/webp", revision: 2 },
    mobileImage: { id: "735a095a-5704-487c-9cd1-c4b73767ce7e", url: "/images/signup-raffle/home-c.webp", width: 1536, height: 1024, mimeType: "image/webp", revision: 2 },
    video: { desktop: "/public-assets/cms-assets/home-banners/video/signup-raffle-loop-v1", mobile: null },
  };
}

/** 래플 배너가 가리킬 수 있는 주소인지(DB에 등록된 배너는 id가 달라도 같은 주소를 가진다). */
export const isSignupRaffleBanner = (banner: { id: string; href?: string }) => banner.id === SIGNUP_RAFFLE_BANNER_ID || banner.href?.split("?")[0] === "/s/raffle";

/**
 * 마감 뒤 홈 배너(RAFFLE-AFTERCARE-1129): 그림·제목은 그대로 두고 글만 날짜로 바꾼다.
 * 응모 중에는 등록된 그대로, 마감~발표 전에는 '결과 발표 12월 18일', 발표 뒤에는 '결과 확인', 발표 7일 뒤(12/25)에는 내린다(null).
 * 래플 배너가 아니면 그대로 돌려준다. `aftercare`는 홈 배너가 '응모하기' 문구로 덮어쓰지 않게 하는 표시다.
 */
export function signupRaffleBannerAt(banner: HomeBanner, locale: AppLocale, time: number = Date.now(), policy = rafflePolicySchema.parse({})): HomeBanner | null {
  if (!isSignupRaffleBanner(banner)) return banner;
  const stage = raffleStage(time, policy);
  if (stage === "open") return banner;
  if (time > Date.parse(policy.aftercareEndsAt)) return null;
  const text = (key: Parameters<typeof raffleAftercareText>[1], values?: Record<string, string | number>) => raffleAftercareText(locale, key, values);
  const winners = signupRaffleText(locale, "winners");
  return stage === "waiting"
    ? { ...banner, description: `US$400 · ${winners} · ${text("closedShort")}`, ctaLabel: text("bannerWait", { date: raffleAnnounceDate(locale, Date.parse(policy.announcesAt)) }), aftercare: true }
    : { ...banner, description: `US$400 · ${winners} · ${text("announce")}`, ctaLabel: text("check"), aftercare: true };
}
