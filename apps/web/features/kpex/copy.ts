import type { AppLocale } from "@/i18n/locales";

export type KpexLocale = "ko" | "en";
/** The page is written in two languages. Every other language reads the English copy. */
export const kpexLocale = (locale: AppLocale): KpexLocale => (locale === "ko" ? "ko" : "en");

export const kpexCopy = {
  en: {
    official: "Official",
    nav: "KPEX",
    banner: { title: "Brand booths and broadcast sponsors wanted", date: "May 29–31, 2027 · Javits Center, New York", contact: "Contact us" },
    brands: { title: "For brands", open: "Open" },
    offers: [
      { key: "broadcast", title: "Broadcast sponsorship", lines: ["MADE IN KOREA (working title)", "Filmed at KPEX · Pricing and terms on request"], alt: "A packed concert crowd in front of a large stage screen" },
      { key: "booth", title: "Brand booths", lines: ["8 K-category halls", "Booth sizes and pricing on request"], alt: "Two people shaking hands at a trade show" },
    ],
    categories: { title: "K categories", items: ["K-Pop", "K-Drama", "K-Comics", "K-Beauty", "K-Food", "K-Gaming", "K-Tourism", "K-Business"] },
    schedule: { title: "KPEX 2027", note: "May 29–31 · Javits Center" },
    alert: {
      title: "Ticket alerts", email: "Email address", submit: "Notify me", subscribed: "Subscribed",
      consent: "I agree to receive KPEX emails", invalid: "Enter a valid email address.", needConsent: "Check the box to receive KPEX emails.",
      limited: "Too many tries. Try again in an hour.", unavailable: "Could not save your address. Try again.",
    },
  },
  ko: {
    official: "공식",
    nav: "KPEX",
    banner: { title: "브랜드 부스·방송 스폰서 모집", date: "2027. 5. 29.–31. · 뉴욕 Javits Center", contact: "참가 문의하기" },
    brands: { title: "브랜드 참가", open: "모집 중" },
    offers: [
      { key: "broadcast", title: "방송 스폰서십", lines: ["MADE IN KOREA(가제)", "현장 촬영 · 가격 문의"], alt: "큰 무대 화면 앞을 가득 채운 공연 관객" },
      { key: "booth", title: "브랜드 부스", lines: ["K 카테고리 8개 홀", "규격·가격 문의"], alt: "박람회에서 악수하는 두 사람" },
    ],
    categories: { title: "K 카테고리", items: ["K-팝", "K-드라마", "K-코믹스", "K-뷰티", "K-푸드", "K-게이밍", "K-관광", "K-비즈니스"] },
    schedule: { title: "KPEX 2027", note: "5. 29.–31. · Javits Center" },
    alert: {
      title: "티켓 오픈 알림", email: "이메일 주소", submit: "알림 받기", subscribed: "신청했어요",
      consent: "KPEX 소식 메일을 받는 데 동의해요", invalid: "이메일 주소를 확인해 주세요.", needConsent: "메일 수신에 동의해 주세요.",
      limited: "잠시 후 다시 시도해 주세요.", unavailable: "주소를 저장하지 못했어요. 다시 시도해 주세요.",
    },
  },
} as const;

export const kpexImages = {
  banner: "/images/kpex/banner.webp",
  broadcast: "/images/kpex/offer-broadcast.webp",
  booth: "/images/kpex/offer-booth.webp",
  categories: ["kpop", "kdrama", "kcomics", "kbeauty", "kfood", "kgaming", "ktourism"].map((name) => `/images/kpex/${name}.webp`).concat("/images/kpex/offer-booth.webp"),
} as const;
