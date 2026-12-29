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
    lead: {
      title: "KPEX 2027 inquiry", ask: "Inquire", interest: "Interest",
      interests: { broadcast: "Broadcast sponsorship", booth: "Brand booth", both: "Both", other: "Other" },
      company: "Company or brand", name: "Contact name", email: "Reply email", phone: "Phone (optional)", categories: "Categories (optional)", message: "Message (optional)",
      consent: "I agree that my information may be used to answer this inquiry.", submit: "Send inquiry", done: "Done", close: "Close",
      successTitle: "Your inquiry has been received", successBody: "We will reply to the email you entered.",
      duplicateTitle: "We already have this inquiry", duplicateBody: "An inquiry from this email is on file. We will reply by email.",
      errors: {
        interest: "Choose what you are interested in.", company: "Enter your company or brand name.", name: "Enter a contact name.", email: "Enter a valid email address.",
        phone: "Check the phone number.", consent: "Check the consent box.", limited: "Too many tries. Try again in an hour.", unavailable: "Could not send your inquiry. Try again.",
      },
    },
    map: { show: "Show map", open: "Open in Google Maps", title: "Map of Javits Center" },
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
    lead: {
      title: "KPEX 2027 참가 문의", ask: "문의하기", interest: "관심 분야",
      interests: { broadcast: "방송 프로그램 스폰서십", booth: "일반 부스 참가", both: "둘 다", other: "기타" },
      company: "회사·브랜드명", name: "담당자명", email: "회신 이메일", phone: "연락처 (선택)", categories: "관심 카테고리 (선택)", message: "문의 내용 (선택)",
      consent: "문의 응대와 회신을 위해 입력한 개인정보를 이용하는 데 동의해요.", submit: "문의 보내기", done: "확인", close: "닫기",
      successTitle: "문의를 접수했어요", successBody: "담당자가 확인한 뒤 입력하신 이메일로 연락드릴게요.",
      duplicateTitle: "이미 접수한 문의예요", duplicateBody: "같은 이메일로 받은 문의가 있어요. 담당자가 메일로 연락드릴게요.",
      errors: {
        interest: "관심 분야를 골라 주세요.", company: "회사·브랜드명을 입력해 주세요.", name: "담당자명을 입력해 주세요.", email: "이메일 주소를 확인해 주세요.",
        phone: "연락처를 확인해 주세요.", consent: "개인정보 이용에 동의해 주세요.", limited: "잠시 후 다시 시도해 주세요.", unavailable: "문의를 보내지 못했어요. 다시 시도해 주세요.",
      },
    },
    map: { show: "지도 보기", open: "Google 지도에서 열기", title: "Javits Center 지도" },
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
  venueMap: "/images/kpex/venue-map.webp",
  booth: "/images/kpex/offer-booth.webp",
  categories: ["kpop", "kdrama", "kcomics", "kbeauty", "kfood", "kgaming", "ktourism"].map((name) => `/images/kpex/${name}.webp`).concat("/images/kpex/offer-booth.webp"),
} as const;

/** Javits Center's published address; the map preview image is centred on the building. */
export const kpexVenue = { name: "Javits Center", address: "429 11th Ave, New York, NY 10001" } as const;
