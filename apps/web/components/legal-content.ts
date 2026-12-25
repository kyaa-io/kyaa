import { parseAppLocale } from "@/i18n/locales";
import { messages as localizedMessages } from "@/i18n/catalogs/components__legal-content";
import { additionalLocales, mongolianOrEnglish } from "@/i18n/messages";
import type { FanLocale } from "./fan-shell/fan-app-shell";

export type LegalDocumentId = "privacy" | "terms";

export type LegalSection = {
  heading: string;
  paragraphs?: readonly string[];
  items?: readonly string[];
  contact?: {
    before: string;
    email: "support@kyaa.io";
    after?: string;
  };
  table?: {
    head: readonly string[];
    rows: readonly (readonly string[])[];
  };
};

export type LegalDocumentContent = {
  metadataTitle: string;
  metadataDescription: string;
  title: string;
  description: string;
  sections: readonly LegalSection[];
  /** 요금 안내·환불 정책처럼 언어별 시행일 라벨이 없는 문서가 직접 쓴다. */
  effectiveDate?: string;
  /** 문서 본문이 화면 언어와 다른 언어일 때의 언어 표시. */
  lang?: string;
  /** 시행일 아래에 두는 다른 판 링크(이전 약관·개정 약관). */
  versionLink?: { href: `/terms${string}`; label: string };
};

/**
 * 이용약관 개정(TERMS-5-REVISE-1201): 5조를 요금 안내의 마일리지 값에 맞췄다. 게임 추가 판의 2·3번째 값이
 * 20에서 30·50으로 오른 불리한 변경이라 공지일에서 30일 이상 지난 날부터 시행한다(legal-pages.test.tsx).
 * 공지 게시일이 달라지면 두 날짜를 함께 고친다. 약관 화면의 날짜와 링크 글, 요금 안내·케미 안내의 추가 판 글이 바뀌는 날은 모두 이 값에서 나온다.
 * 시행일 전의 실제 차감(한 판 20·하루 3판)은 DB `chemi_extra_play_limit` 의 날짜가 정하며 이 시행일과 같아야 한다(legal-pages.test.tsx).
 */
export const termsRevision = {
  noticeDate: "2026-12-02",
  effectiveDate: "2027-01-01",
  previousEffectiveDate: "2026-11-23",
} as const;

/** 태국어는 불기가 아니라 서력으로 적는다(다른 언어와 같은 해). */
export function legalDate(isoDate: string, locale: string) {
  const date = new Intl.DateTimeFormat(locale === "th" ? "th-u-ca-gregory" : locale, { dateStyle: "long", timeZone: "UTC" })
    .format(new Date(`${isoDate}T00:00:00Z`));
  // 프랑스어는 매달 첫날을 "1er" 로 적는다.
  return locale === "fr" ? date.replace(/^1 /, "1er ") : date;
}

function termsDates(template: string, locale: string) {
  return template
    .replace("{notice}", legalDate(termsRevision.noticeDate, locale))
    .replace("{effective}", legalDate(termsRevision.effectiveDate, locale));
}

export const legalLabels = {
  ko: {
    notice: "kyaa 법적 고지",
    effectiveDate: {
      privacy: "시행일: 2026년 9월 11일",
      terms: termsDates("공지일: {notice} · 시행일: {effective}", "ko"),
    },
    previousTerms: `이전 약관 보기 (${legalDate(termsRevision.previousEffectiveDate, "ko")} 시행)`,
    revisedTerms: `개정 약관 보기 (${legalDate(termsRevision.effectiveDate, "ko")} 시행)`,
    home: "홈",
    homeAriaLabel: "홈으로 돌아가기",
    languageAriaLabel: "언어 선택, 현재 한국어",
  },
  get mn() { return mongolianOrEnglish(this.en, (translationLocale) => ({
    notice: localizedMessages.m9cc8a37e9587[translationLocale],
    effectiveDate: {
      privacy: localizedMessages.m04176cbfe77c[translationLocale],
      terms: termsDates(localizedMessages.m05574b4c58bb[translationLocale], translationLocale),
    },
    previousTerms: localizedMessages.termsPreviousLink[translationLocale]
      .replace("{date}", legalDate(termsRevision.previousEffectiveDate, translationLocale)),
    revisedTerms: localizedMessages.termsRevisedLink[translationLocale]
      .replace("{date}", legalDate(termsRevision.effectiveDate, translationLocale)),
    home: localizedMessages.m2a9616d0c0b5[translationLocale],
    homeAriaLabel: localizedMessages.mb05381200dbb[translationLocale],
    languageAriaLabel: localizedMessages.m3430a7f445df[translationLocale],
  })); },
  en: {
    notice: "kyaa Legal Notice",
    effectiveDate: {
      privacy: "Effective date: September 11, 2026",
      terms: termsDates("Notice date: {notice} · Effective date: {effective}", "en"),
    },
    previousTerms: `See the previous Terms (effective ${legalDate(termsRevision.previousEffectiveDate, "en")})`,
    revisedTerms: `See the revised Terms (effective ${legalDate(termsRevision.effectiveDate, "en")})`,
    home: "Home",
    homeAriaLabel: "Return home",
    languageAriaLabel: "Choose language, currently English",
  },

  ...additionalLocales((translationLocale) => ({
    notice: localizedMessages.m9cc8a37e9587[translationLocale],
    effectiveDate: {
      privacy: localizedMessages.m04176cbfe77c[translationLocale],
      terms: termsDates(localizedMessages.m05574b4c58bb[translationLocale], translationLocale),
    },
    previousTerms: localizedMessages.termsPreviousLink[translationLocale]
      .replace("{date}", legalDate(termsRevision.previousEffectiveDate, translationLocale)),
    revisedTerms: localizedMessages.termsRevisedLink[translationLocale]
      .replace("{date}", legalDate(termsRevision.effectiveDate, translationLocale)),
    home: localizedMessages.m2a9616d0c0b5[translationLocale],
    homeAriaLabel: localizedMessages.mb05381200dbb[translationLocale],
    languageAriaLabel: localizedMessages.m3430a7f445df[translationLocale],
  }))
} as const satisfies Record<FanLocale, {
  notice: string;
  effectiveDate: Record<LegalDocumentId, string>;
  previousTerms: string;
  revisedTerms: string;
  home: string;
  homeAriaLabel: string;
  languageAriaLabel: string;
}>;

export const legalDocuments = {
  privacy: {
    ko: {
      metadataTitle: "개인정보처리방침 | kyaa",
      metadataDescription: "kyaa 개인정보처리방침",
      title: "개인정보처리방침",
      description: "Sallylab Inc.는 kyaa를 이용하는 팬의 개인정보를 필요한 범위에서만 처리하고 안전하게 보호하기 위해 다음과 같이 개인정보처리방침을 안내합니다.",
      effectiveDate: "시행일: 2026년 11월 26일",
      sections: [
        {
          heading: "1. 처리하는 개인정보",
          paragraphs: ["회사는 회원가입과 서비스 제공 과정에서 다음 정보를 처리할 수 있습니다."],
          items: [
            "Google 및 Privy 인증 식별자, 인증된 이메일 주소",
            "닉네임, Embedded Wallet 주소와 체인 식별 정보",
            "팬 인증 참여와 결과, Fan Passport 및 Stamp 발급·상태 정보",
            "LIVE 예약·출석·설문 참여 정보",
            "혜택 신청·수령·사용 상태와 알림 설정·구독 정보",
            "선택 사항: 카카오 알림톡 수신을 직접 등록한 경우 카카오 계정에서 확인한 국내 휴대전화번호, 마스킹된 표시값, 카카오 계정 식별자 해시, 동의·철회 및 발송 상태 정보",
            "선택 사항: 이벤트·혜택 안내(광고성 정보) 이메일 수신에 동의한 경우 수신 동의 여부, 동의·철회 일시, 동의·철회 처리 결과 안내 메일의 발송 상태 정보. 이메일 주소는 위의 인증된 이메일 주소를 사용합니다.",
            "실물 혜택 배송 또는 현장 수령을 위한 이름·연락처와, 배송 시 우편번호·주소",
            "수동 팬 인증을 위해 직접 제출한 설명·증빙 이미지, 제출·심사 상태와 보상 기록",
            "공지 댓글 본문, 공개 닉네임·캐릭터, 팬 순위와 선택적으로 공개한 팬 활동",
            "프로계정 소유자가 Instagram 연결에 동의한 경우 계정 ID·사용자명, 암호화한 접근 토큰과 만료시각, 최근 게시물의 설명·게시시각·원본 링크·미디어 주소",
            "케미를 이용하는 경우: 생년월일과 양력·음력 구분, 선택 사항으로 태어난 시간·성별·태어난 곳, 생일 정보 저장에 동의한 시각, 사주·운세·별자리·타로 풀이 기록",
            "케미에서 궁합을 보려고 이용자가 직접 저장한 상대의 별명과 생년월일, 선택 사항으로 태어난 시간·성별. 상대의 정보는 회원이 그 사람의 동의를 받은 뒤 입력해야 합니다.",
            "케미 게임 기록과 순위(점수, 닉네임)",
            "서비스 이용 과정에서 생성되는 접속 기록, 오류 및 보안 이벤트",
          ],
        },
        {
          heading: "2. 처리 목적",
          items: [
            "회원 식별, 로그인 유지 및 계정 보호",
            "팬 인증, Passport·Stamp 발급과 소유자 확인",
            "비공개 증빙 심사와 보상 지급, 댓글 운영, 팬 순위 집계 및 이용자가 선택한 팬 활동 공개",
            "연결에 동의한 Instagram 프로계정의 최근 활동을 해당 팬페이지에 표시하고 연결을 유지",
            "LIVE 예약·출석·설문 및 혜택 제공",
            "알림 발송, 문의 대응과 서비스 품질 개선",
            "카카오 알림톡 수신 동의를 확인하고 카카오 계정의 전화번호로 서비스 알림을 발송하며, 제공사 접수와 최종 배달 결과 확인",
            "이용자가 선택하여 동의한 경우에 한해 래플·이벤트·혜택 안내(광고성 정보)를 이메일로 발송하고, 동의·철회 사실과 처리 결과를 이메일로 안내. 동의하지 않아도 회원가입과 서비스 이용에는 영향이 없습니다.",
            "케미의 사주·운세·별자리·궁합 풀이 계산과 풀이 기록 저장, 게임 순위 집계와 표시. 게임 순위와 도전 링크에는 닉네임(정하지 않았으면 '팬')과 점수가 표시되며, 로그인하지 않은 사람도 볼 수 있습니다.",
            "부정 이용 방지, 보안 사고 대응과 법적 의무 이행",
          ],
        },
        {
          heading: "3. 보유 및 이용 기간",
          paragraphs: ["개인정보는 서비스 제공과 계정 유지에 필요한 기간 동안 보유하며, 처리 목적이 달성되거나 이용자가 삭제를 요청한 경우 지체 없이 파기합니다. 실물 혜택 수령 정보는 배송 또는 현장 수령 완료 후 30일이 지나면 삭제합니다. 카카오 알림톡 수신 동의를 철회하거나 Kakao 연결을 해제하면 kyaa 내부 저장소의 원본 전화번호와 완료되지 않은 등록 정보를 삭제합니다. 동의·철회 이력, 발송 대조값과 제공사 접수·결과 기록은 관계 법령 준수, 분쟁 또는 보안 대응에 필요한 범위와 기간 동안 분리하여 보관할 수 있습니다. 이벤트·혜택 안내 이메일은 수신 동의가 유지되는 동안 발송하며, 동의를 철회하면 해당 이메일 발송을 중단합니다. 철회 후에도 수신 동의·철회 일시와 처리 결과 기록은 위와 같이 분리하여 보관할 수 있습니다. 그 밖에 관계 법령에서 일정 기간 보관을 요구하는 경우에도 해당 목적에 필요한 범위와 기간 동안 분리하여 보관할 수 있습니다.", "케미에 저장한 생일 정보와 궁합 상대 정보는 MY > 내 생일 정보에서 언제든 지울 수 있으며, 지우면 그 생일로 계산한 풀이 기록도 함께 삭제합니다. 회원 탈퇴 시에도 함께 삭제합니다. 만 14세 미만으로 확인되는 생년월일은 저장하지 않습니다."],
        },
        {
          heading: "4. 외부 서비스 이용 및 처리 위탁",
          items: ["Instagram 연결은 프로계정 소유자의 별도 동의로 진행됩니다. kyaa는 기본 읽기 권한을 사용하며 게시·댓글 작성·메시지 전송 권한을 요청하지 않습니다. 미디어 원본 파일을 보관하지 않고 Instagram이 제공하는 주소로 표시하며, 카드를 누르면 원본 게시물로 이동합니다.", "연결 해제 또는 유효한 삭제 요청을 처리하면 kyaa의 해당 계정 정보·접근 토큰·미디어 캐시·연결 진행 정보를 삭제합니다. 삭제 확인코드는 해시로 30일, 삭제와 재연결의 경합 방지용 계정 해시는 최대 2일 보관한 후 정리합니다. Meta 측 접근 권한은 Instagram의 앱 및 웹사이트 설정에서도 직접 철회할 수 있습니다.", "카카오 알림톡 등록은 이용자의 별도 동의 후 Kakao의 phone_number 권한으로 해당 카카오 계정에서 확인된 전화번호를 조회합니다. 이 과정에서 발급된 Kakao 접근 토큰은 보관하지 않습니다.", "수탁자: 솔라피 주식회사(SOLAPI). 위탁 업무: 카카오 알림톡 발송과 제공사 접수·배달 결과 확인. 이 업무를 위해 수신 전화번호와 메시지 발송에 필요한 정보가 전달됩니다. 솔라피 주식회사는 공식 개인정보처리방침에 따라 수신번호·메시지 내용·발송일시·발송결과 등 메시지 발송 이력을 발송일로부터 1년간 보관합니다."],
          paragraphs: ["회사는 로그인과 Embedded Wallet 제공을 위해 Google 및 Privy의 인증·지갑 서비스를 이용합니다. 각 서비스 제공자는 인증 과정에서 필요한 식별 정보와 기술 정보를 자체 정책에 따라 처리할 수 있습니다. 회사는 서비스 제공에 필요한 범위를 넘어 개인정보를 판매하지 않습니다."],
        },
        {
          heading: "5. 이용자의 권리",
          paragraphs: ["이용자는 자신의 개인정보에 대한 열람, 정정, 삭제, 처리 정지 및 동의 철회를 요청할 수 있습니다. 요청은 아래 이메일로 접수할 수 있으며, 회사는 본인 확인 후 관계 법령에 따라 처리합니다.", "이벤트·혜택 안내(광고성 정보) 이메일 수신 동의는 선택 사항이며, 설정 > 알림에서 언제든 끄거나 다시 켤 수 있습니다. 동의 또는 철회가 처리되면 그 결과를 이메일로 알려 드립니다. 동의하지 않거나 철회해도 서비스 이용에는 영향이 없습니다."],
        },
        {
          heading: "6. 안전성 확보 조치",
          paragraphs: ["회사는 인증 정보의 서버 검증, 권한에 따른 접근 통제, 민감 정보의 비공개 처리, 운영 기록의 제한과 점검 등 개인정보 보호에 필요한 기술적·관리적 조치를 적용합니다."],
        },
        {
          heading: "7. 문의처",
          contact: {
            before: "개인정보 보호와 관련한 문의 및 권리 행사는 Sallylab Inc.의 개인정보 담당 창구 ",
            email: "support@kyaa.io",
            after: "로 보내 주세요.",
          },
        },
        {
          heading: "8. 방침의 변경",
          paragraphs: ["법령이나 서비스 내용이 변경되어 본 방침을 수정하는 경우, 시행 전에 kyaa 서비스 내에서 변경 내용과 시행일을 안내합니다."],
        },
      ],
    },
    get mn() { return mongolianOrEnglish(this.en, (translationLocale) => ({
      metadataTitle: localizedMessages.m6fd73ee9a050[translationLocale],
      metadataDescription: localizedMessages.mc249cedcdc5e[translationLocale],
      title: localizedMessages.m11f0aaaa4630[translationLocale],
      description: localizedMessages.me46e68309758[translationLocale],
      sections: [
        {
          heading: localizedMessages.m1eda7bbe7402[translationLocale],
          paragraphs: [localizedMessages.m7148a2909419[translationLocale]],
          items: [
            localizedMessages.mf46ad39f8ac8[translationLocale],
            localizedMessages.m551ea6d7a5fd[translationLocale],
            localizedMessages.mc93e006ee387[translationLocale],
            localizedMessages.mbf510e8cc83f[translationLocale],
            localizedMessages.m8dfa1127c83f[translationLocale],
            localizedMessages.m63755271545d[translationLocale],
            localizedMessages.m80919aa4dd0b[translationLocale],
            localizedMessages.ma0ef3740bf9e[translationLocale],
            localizedMessages.med00b7b0db1c[translationLocale],
            localizedMessages.mac7c32165c01[translationLocale],
            localizedMessages.m547fc19cd397[translationLocale],
          ],
        },
        {
          heading: localizedMessages.m545a59e117eb[translationLocale],
          items: [
            localizedMessages.mbd658d40c9c6[translationLocale],
            localizedMessages.m3c70ccdab9f7[translationLocale],
            localizedMessages.m519c6a229017[translationLocale],
            localizedMessages.mab062c798b3e[translationLocale],
            localizedMessages.m992c6448a94c[translationLocale],
            localizedMessages.m617a63ce368c[translationLocale],
            localizedMessages.md1a62d2db05f[translationLocale],
            localizedMessages.m42eec045cd6d[translationLocale],
          ],
        },
        {
          heading: localizedMessages.mb7cc854484c7[translationLocale],
          paragraphs: [localizedMessages.mc54081fa5ad1[translationLocale]],
        },
        {
          heading: localizedMessages.m07d5d91060a1[translationLocale],
          items: [localizedMessages.mbf80c131b865[translationLocale], localizedMessages.m093f5c2b4d55[translationLocale], localizedMessages.m2f8221b0ed77[translationLocale], localizedMessages.m1089057df78a[translationLocale]],
          paragraphs: [localizedMessages.m6aebcb01b417[translationLocale]],
        },
        {
          heading: localizedMessages.m9f47bb265455[translationLocale],
          paragraphs: [localizedMessages.mc981a802e0a2[translationLocale]],
        },
        {
          heading: localizedMessages.m1276cd5b884a[translationLocale],
          paragraphs: [localizedMessages.m3d15e3a06d46[translationLocale]],
        },
        {
          heading: localizedMessages.m24722fff928d[translationLocale],
          contact: {
            before: localizedMessages.mad0f86fcbb93[translationLocale],
            email: "support@kyaa.io",
            after: ".",
          },
        },
        {
          heading: localizedMessages.mfcb8a52b9ae3[translationLocale],
          paragraphs: [localizedMessages.ma09e75b8e30f[translationLocale]],
        },
      ],
    })); },
    en: {
      metadataTitle: "Privacy Policy | kyaa",
      metadataDescription: "kyaa Privacy Policy",
      title: "Privacy Policy",
      description: "Sallylab Inc. provides this Privacy Policy to explain how we process only the personal information necessary to operate kyaa and how we protect it securely.",
      effectiveDate: "Effective date: November 26, 2026",
      sections: [
        {
          heading: "1. Personal Information We Process",
          paragraphs: ["We may process the following information when you create an account and use the service."],
          items: [
            "Google and Privy authentication identifiers and your verified email address",
            "Nickname, Embedded Wallet address, and blockchain network identifiers",
            "Fan verification participation and results, and Fan Passport and Stamp issuance and status information",
            "LIVE reservations, attendance, and survey participation information",
            "Benefit application, receipt, and usage status, and notification settings and subscription information",
            "Optional: when you register for Kakao service notifications, the Korean mobile phone number confirmed through your Kakao account, its masked display value, a hash of the Kakao account identifier, and consent, withdrawal, and delivery status information",
            "Optional: when you consent to receive event and offer announcement (advertising) emails, whether you consented, the time you consented or withdrew, and the delivery status of the email confirming that result. We use the verified email address listed above.",
            "Name and phone number for physical reward delivery or on-site pickup, plus postal code and address when shipping is required",
            "Descriptions and evidence images you submit for manual fan verification, review status, and reward records",
            "Notice comments, public nicknames and characters, fan rankings, and fan activity you choose to make public",
            "When a professional account owner consents to Instagram connection: account ID and username, encrypted access token and expiry time, and recent post captions, timestamps, original links, and media URLs",
            "When you use Chemi: your date of birth and whether it is solar or lunar, optionally your birth time, gender, and birthplace, the time you consented to saving your birth details, and your saju, fortune, zodiac, and tarot reading records",
            "For Chemi compatibility readings, the nickname and date of birth of a person you save yourself, and optionally their birth time and gender. You must have that person's consent before you enter their details.",
            "Chemi game records and rankings (scores and nickname)",
            "Access logs, errors, and security events generated while you use the service",
          ],
        },
        {
          heading: "2. Purposes of Processing",
          items: [
            "Identifying members, maintaining login sessions, and protecting accounts",
            "Providing fan verification, issuing Passports and Stamps, and confirming ownership",
            "Privately reviewing evidence, granting rewards, moderating comments, calculating fan rankings, and displaying fan activity you choose to share",
            "Displaying recent activity from a consenting Instagram professional account on its fan page and maintaining the connection",
            "Providing LIVE reservations, attendance, surveys, and benefits",
            "Sending notifications, responding to inquiries, and improving service quality",
            "Confirming consent for Kakao service notifications, sending service notifications to the phone number on the Kakao account, and checking provider acceptance and final delivery results",
            "Only if you choose to consent, sending raffle, event, and offer announcements (advertising) by email, and confirming your consent or withdrawal and its result by email. You can sign up and use the service without consenting.",
            "Calculating Chemi saju, fortune, zodiac, and compatibility readings, saving reading records, and calculating and displaying game rankings. Game rankings and challenge links show your nickname (\"Fan\" if you have not set one) and score, and can be seen by people who are not signed in.",
            "Preventing misuse, responding to security incidents, and complying with legal obligations",
          ],
        },
        {
          heading: "3. Retention and Use Period",
          paragraphs: ["We retain personal information for as long as necessary to provide the service and maintain your account. We delete it without undue delay when the purpose of processing has been fulfilled or when you request deletion. We delete physical reward recipient details 30 days after shipping or on-site pickup is completed. If you withdraw consent for Kakao service notifications or disconnect Kakao, we delete the original phone number from kyaa systems and any incomplete registration information. Consent and withdrawal history, delivery correlation values, and provider acceptance and result records may be stored separately for the scope and period necessary to comply with applicable laws, resolve disputes, or respond to security incidents. We send event and offer announcement emails only while your consent remains in effect, and stop sending them when you withdraw it. After withdrawal, the consent and withdrawal times and result records may be stored separately as described above. We may also store information separately where applicable laws require retention for a certain period.", "You can delete the birth details and compatibility partners you saved in Chemi at any time in MY > My birth details. Deleting them also deletes the reading records calculated from that birth date. They are also deleted when you delete your account. We do not save a date of birth that shows you are under 14."],
        },
        {
          heading: "4. External Services and Processing Providers",
          // hangul-ok: 수탁사의 법정 상호(원문)
          items: ["Instagram connection requires separate consent from the professional account owner. kyaa requests basic read access, without publishing, commenting, or messaging permissions. We display media using Instagram-provided URLs without storing the original media files; cards open the original posts.", "When disconnection or a valid deletion request is processed, kyaa deletes the connected account information, access token, media cache, and connection-flow data. A hashed deletion confirmation code is retained for 30 days, and an account hash used to prevent deletion/reconnection races for up to 2 days before cleanup. Account owners can also revoke Meta access in Instagram's Apps and Websites settings.", "Kakao service notification registration uses Kakao's phone_number permission, with your separate consent, to read the phone number confirmed through that Kakao account. We do not retain the Kakao access token issued during this process.", "Processor: 솔라피 주식회사 (SOLAPI). Processing service: sending Kakao service notifications and checking provider acceptance and delivery results. The recipient phone number and information required to send the message are provided for this service. Under its official Privacy Policy, 솔라피 주식회사 retains message delivery records, including the recipient number, message content, delivery time, and delivery result, for one year from the delivery date."],
          paragraphs: ["We use Google and Privy authentication and wallet services to provide login and Embedded Wallet functionality. Each provider may process identifiers and technical information required for authentication under its own policies. We do not sell personal information beyond what is necessary to provide the service."],
        },
        {
          heading: "5. Your Rights",
          paragraphs: ["You may request access to, correction or deletion of, restriction of processing of, or withdrawal of consent for your personal information. You may submit a request using the email address below. After verifying your identity, we will process the request in accordance with applicable laws.", "Consent to receive event and offer announcement (advertising) emails is optional. You can turn it off or on again at any time in Settings > Notifications. When your consent or withdrawal is processed, we will email you the result. Not consenting, or withdrawing, does not affect your use of the service."],
        },
        {
          heading: "6. Security Measures",
          paragraphs: ["We apply technical and administrative measures necessary to protect personal information, including server-side verification of authentication information, role-based access controls, non-public handling of sensitive information, and restricted access to and review of operational records."],
        },
        {
          heading: "7. Contact",
          contact: {
            before: "For privacy inquiries or requests to exercise your rights, contact the Sallylab Inc. privacy team at ",
            email: "support@kyaa.io",
            after: ".",
          },
        },
        {
          heading: "8. Changes to This Policy",
          paragraphs: ["If we revise this Policy because of changes to applicable laws or the service, we will provide notice of the changes and their effective date through the kyaa service before the revised Policy takes effect."],
        },
      ],
    },

  ...additionalLocales((translationLocale) => ({
      metadataTitle: localizedMessages.m6fd73ee9a050[translationLocale],
      metadataDescription: localizedMessages.mc249cedcdc5e[translationLocale],
      title: localizedMessages.m11f0aaaa4630[translationLocale],
      description: localizedMessages.me46e68309758[translationLocale],
      sections: [
        {
          heading: localizedMessages.m1eda7bbe7402[translationLocale],
          paragraphs: [localizedMessages.m7148a2909419[translationLocale]],
          items: [
            localizedMessages.mf46ad39f8ac8[translationLocale],
            localizedMessages.m551ea6d7a5fd[translationLocale],
            localizedMessages.mc93e006ee387[translationLocale],
            localizedMessages.mbf510e8cc83f[translationLocale],
            localizedMessages.m8dfa1127c83f[translationLocale],
            localizedMessages.m63755271545d[translationLocale],
            localizedMessages.m80919aa4dd0b[translationLocale],
            localizedMessages.ma0ef3740bf9e[translationLocale],
            localizedMessages.med00b7b0db1c[translationLocale],
            localizedMessages.mac7c32165c01[translationLocale],
            localizedMessages.m547fc19cd397[translationLocale],
          ],
        },
        {
          heading: localizedMessages.m545a59e117eb[translationLocale],
          items: [
            localizedMessages.mbd658d40c9c6[translationLocale],
            localizedMessages.m3c70ccdab9f7[translationLocale],
            localizedMessages.m519c6a229017[translationLocale],
            localizedMessages.mab062c798b3e[translationLocale],
            localizedMessages.m992c6448a94c[translationLocale],
            localizedMessages.m617a63ce368c[translationLocale],
            localizedMessages.md1a62d2db05f[translationLocale],
            localizedMessages.m42eec045cd6d[translationLocale],
          ],
        },
        {
          heading: localizedMessages.mb7cc854484c7[translationLocale],
          paragraphs: [localizedMessages.mc54081fa5ad1[translationLocale]],
        },
        {
          heading: localizedMessages.m07d5d91060a1[translationLocale],
          items: [localizedMessages.mbf80c131b865[translationLocale], localizedMessages.m093f5c2b4d55[translationLocale], localizedMessages.m2f8221b0ed77[translationLocale], localizedMessages.m1089057df78a[translationLocale]],
          paragraphs: [localizedMessages.m6aebcb01b417[translationLocale]],
        },
        {
          heading: localizedMessages.m9f47bb265455[translationLocale],
          paragraphs: [localizedMessages.mc981a802e0a2[translationLocale]],
        },
        {
          heading: localizedMessages.m1276cd5b884a[translationLocale],
          paragraphs: [localizedMessages.m3d15e3a06d46[translationLocale]],
        },
        {
          heading: localizedMessages.m24722fff928d[translationLocale],
          contact: {
            before: localizedMessages.mad0f86fcbb93[translationLocale],
            email: "support@kyaa.io",
            after: ".",
          },
        },
        {
          heading: localizedMessages.mfcb8a52b9ae3[translationLocale],
          paragraphs: [localizedMessages.ma09e75b8e30f[translationLocale]],
        },
      ],
    }))
},
  terms: {
    ko: {
      metadataTitle: "이용약관 | kyaa",
      metadataDescription: "kyaa 서비스 이용약관",
      title: "이용약관",
      description: "이 약관은 Sallylab Inc.가 제공하는 kyaa 서비스의 이용 조건과 회사 및 이용자의 권리와 책임을 정합니다.",
      sections: [
        {
          heading: "1. 약관의 목적과 적용",
          paragraphs: ["이 약관은 kyaa 웹·앱과 이에 연결된 팬 인증, LIVE 참여, Fan Passport, Stamp, 마일리지, 케미(사주·운세·별자리·타로·게임), 혜택 및 알림 기능에 적용됩니다. 이용자는 앱에 가입하거나 로그인하기 전에 이 약관과 개인정보처리방침에 동의해야 합니다."],
        },
        {
          heading: "2. 계정과 인증",
          items: [
            "이용자는 본인이 사용할 권한이 있는 Google 계정으로 로그인해야 합니다.",
            "계정과 인증 수단을 안전하게 관리할 책임은 이용자에게 있습니다.",
            "부정 이용이나 보안 위험이 확인되면 회사는 계정 보호를 위해 이용을 제한하거나 추가 확인을 요청할 수 있습니다.",
          ],
        },
        {
          heading: "3. 팬 인증과 디지털 기록",
          paragraphs: ["팬 인증 결과, Fan Passport, Stamp, 마일리지와 케미의 친밀 기록은 kyaa 안에서 팬 활동을 기록하고 관련 기능을 제공하기 위한 디지털 기록입니다. 별도의 명시가 없는 한 현금, 증권, 투자 상품 또는 회사에 대한 권리를 의미하지 않으며, 현금으로 바꾸거나 다른 회원에게 넘길 수 없습니다."],
        },
        {
          heading: "4. LIVE와 혜택",
          paragraphs: ["LIVE 일정, 예약, 출석 방식과 혜택의 수량·조건·기간은 각 화면에 표시된 안내를 따릅니다. 셀럽, 브랜드 또는 운영상 사유로 일정이나 제공 조건이 변경될 수 있으며, 회사는 가능한 범위에서 변경 내용을 안내합니다."],
        },
        {
          heading: "5. 마일리지",
          items: [
            "회원은 각 화면에 표시된 활동 조건을 채우면 마일리지를 받습니다. 케미에서는 최애를 골라 사주·오늘의 운세·별자리·타로 풀이를 그날(한국 시간 기준) 처음 마치면, 그 최애의 Fan Passport를 가진 회원에게 최애마다 하루 한 번 3 마일리지를 지급합니다. 게임 결과와 결과 공유에는 마일리지를 지급하지 않습니다.",
            "케미의 게임 추가 판(짝 맞추기·최애 런)은 1판에 10 → 30 → 50 → 100\u00a0마일리지를 씁니다. 게임마다 그날(한국 시간 기준)의 무료 판을 다 쓴 뒤 적용하며, 네 번째 추가 판부터 매번 100 마일리지이고 횟수 제한은 없습니다.",
            "게임의 하루 무료 판은 가진 패스포트 중 가장 높은 팬 등급을 따릅니다. 브론즈 3판(패스포트가 없어도 3판), 실버 4판, 골드 5판, 플래티넘 6판, 다이아몬드 7판입니다.",
            "오늘의 운세에서 오늘이 아닌 날짜를 열 때는 날짜 1개에 10 마일리지를 씁니다. 같은 최애로 연 날짜는 다시 봐도 마일리지를 쓰지 않습니다.",
            "새해 운세 달별 풀이는 2026년 12월 26일~2027년 2월 7일(한국 시간)에 이용합니다. 하루 3달은 무료이고, 그 뒤 그날 마일리지로 여는 달은 10 → 30 → 50 → 100\u00a0마일리지이며 네 번째 달부터 매번 100 마일리지입니다. 한국 시간 자정이 지나면 무료 3달부터 다시 셉니다. 이 기간에 이미 연 달은 다시 봐도 마일리지를 쓰지 않습니다.",
            "마일리지는 돈으로 충전하거나 살 수 없고, 현금으로 바꾸거나 다른 회원에게 넘길 수 없습니다.",
            "화면에 표시된 마일리지만 차감합니다. 게임 판이나 운세가 열린 뒤에만 차감하고, 열리지 않으면 차감하지 않습니다.",
            "사용처별 마일리지와 이용 기준은 사용 화면과 요금 안내에도 표시합니다.",
            "중복 지급, 계산 오류, 허위 참여가 확인되면 해당 지급분을 정정할 수 있습니다.",
          ],
        },
        {
          heading: "6. 금지 행위",
          paragraphs: ["음란물, 혐오·폭력 조장, 괴롭힘 등 부적절한 콘텐츠와 악의적인 이용 행위를 허용하지 않습니다. 게시물·댓글·메시지의 금지 표현을 필터링하며, 위반 콘텐츠를 삭제하거나 숨기고 해당 이용자의 서비스 이용을 제한합니다.", "콘텐츠의 신고 기능으로 부적절한 내용을 알리고 사용자 차단 기능으로 상대의 콘텐츠를 내 화면에서 즉시 숨길 수 있습니다. 차단 내역도 운영자에게 전달됩니다. 회사는 신고 접수 후 24시간 이내에 내용을 검토하고, 위반이 확인된 콘텐츠를 제거하며 해당 이용자의 서비스 이용을 제한합니다."],
          items: [
            "타인의 계정, 인증 정보 또는 혜택을 도용하거나 거래하는 행위",
            "자동화 도구, 비정상적인 요청 또는 기술적 우회로 서비스 운영을 방해하는 행위",
            "팬 인증과 참여 결과를 조작하거나 허위 정보를 제출하는 행위",
            "다른 이용자, 셀럽, 브랜드 또는 회사의 권리를 침해하는 행위",
            "관계 법령 또는 공공질서에 위반되는 행위",
          ],
        },
        {
          heading: "7. 서비스 변경과 중단",
          paragraphs: ["회사는 서비스 개선, 보안, 점검, 제휴 관계 또는 불가피한 운영 사유에 따라 기능을 변경하거나 일시 중단할 수 있습니다. 이용자에게 중대한 영향을 주는 변경은 합리적인 방법으로 사전에 안내하되, 긴급한 보안 대응 등 사전 안내가 어려운 경우에는 사후 안내할 수 있습니다."],
        },
        {
          heading: "8. 책임의 범위",
          paragraphs: ["회사는 고의 또는 중대한 과실이 없는 한 천재지변, 통신 장애, 외부 인증·지갑·네트워크 서비스의 장애 또는 이용자의 귀책 사유로 발생한 손해에 책임을 지지 않습니다. 관계 법령상 제한할 수 없는 책임은 이 조항의 영향을 받지 않습니다."],
        },
        {
          heading: "9. 준거법과 관할",
          paragraphs: ["이 약관은 대한민국 법률에 따라 해석됩니다. 서비스 이용과 관련한 분쟁은 당사자 간 협의를 우선하며, 해결되지 않는 경우 대한민국 민사소송법상 관할 법원을 제1심 전속 관할 법원으로 합니다."],
        },
        {
          heading: "10. 문의",
          contact: {
            before: "서비스 또는 약관에 관한 문의는 Sallylab Inc.의 ",
            email: "support@kyaa.io",
            after: "로 보내 주세요.",
          },
        },
      ],
    },
    get mn() { return mongolianOrEnglish(this.en, (translationLocale) => ({
      metadataTitle: localizedMessages.m23fd78f6ad62[translationLocale],
      metadataDescription: localizedMessages.m4b060e1a4d9a[translationLocale],
      title: localizedMessages.m797c79546a11[translationLocale],
      description: localizedMessages.mafff687cb83b[translationLocale],
      sections: [
        {
          heading: localizedMessages.m41633f1be348[translationLocale],
          paragraphs: [localizedMessages.mf85d07a12a73[translationLocale]],
        },
        {
          heading: localizedMessages.m7dc3d9aecc68[translationLocale],
          items: [
            localizedMessages.m3b767a77137d[translationLocale],
            localizedMessages.mafd0b7bdeb56[translationLocale],
            localizedMessages.m3c029677522b[translationLocale],
          ],
        },
        {
          heading: localizedMessages.m2c4577cb1edd[translationLocale],
          paragraphs: [localizedMessages.mfa945b35fc18[translationLocale]],
        },
        {
          heading: localizedMessages.m6ff84b9b6ad2[translationLocale],
          paragraphs: [localizedMessages.m2466a0a8cd85[translationLocale]],
        },
        {
          heading: localizedMessages.termsMilesHeading[translationLocale],
          items: [
            localizedMessages.termsMilesEarn[translationLocale],
            localizedMessages.termsMilesExtraPlay[translationLocale],
            localizedMessages.termsMilesFreePlays[translationLocale],
            localizedMessages.termsMilesFortuneDate[translationLocale],
            localizedMessages.termsMilesNewYear[translationLocale],
            localizedMessages.termsMilesNoCash[translationLocale],
            localizedMessages.termsMilesCharge[translationLocale],
            localizedMessages.termsMilesDisplay[translationLocale],
            localizedMessages.termsMilesCorrection[translationLocale],
          ],
        },
        {
          heading: localizedMessages.m09114dc5d283[translationLocale],
          paragraphs: [localizedMessages.communitySafetyPolicy[translationLocale], localizedMessages.communitySafetyReporting[translationLocale]],
          items: [
            localizedMessages.m25cfb3586924[translationLocale],
            localizedMessages.mcfd02edd4bcc[translationLocale],
            localizedMessages.m734f6fd54a17[translationLocale],
            localizedMessages.m88be4bb35871[translationLocale],
            localizedMessages.m693f3ba837ed[translationLocale],
          ],
        },
        {
          heading: localizedMessages.m9775a3649ecf[translationLocale],
          paragraphs: [localizedMessages.mb227898283ff[translationLocale]],
        },
        {
          heading: localizedMessages.mbb61d0911642[translationLocale],
          paragraphs: [localizedMessages.m8daa4fd4a4d3[translationLocale]],
        },
        {
          heading: localizedMessages.me9967bdb6251[translationLocale],
          paragraphs: [localizedMessages.m73fa0d7a4bb7[translationLocale]],
        },
        {
          heading: localizedMessages.m7464ecc66cee[translationLocale],
          contact: {
            before: localizedMessages.m1fed95c279e9[translationLocale],
            email: "support@kyaa.io",
            after: ".",
          },
        },
      ],
    })); },
    en: {
      metadataTitle: "Terms of Use | kyaa",
      metadataDescription: "kyaa Terms of Use",
      title: "Terms of Use",
      description: "These Terms of Use set out the conditions for using the kyaa service provided by Sallylab Inc. and the rights and responsibilities of the company and its users.",
      sections: [
        {
          heading: "1. Purpose and Scope",
          paragraphs: ["These Terms apply to the kyaa web and app services and their connected fan verification, LIVE participation, Fan Passport, Stamp, miles, Chemi (saju, fortune, zodiac, tarot, and games), benefit, and notification features. Before registering or logging in to the app, you must agree to these Terms and the Privacy Policy."],
        },
        {
          heading: "2. Accounts and Authentication",
          items: [
            "You must sign in with a Google account that you are authorized to use.",
            "You are responsible for keeping your account and authentication methods secure.",
            "If misuse or a security risk is identified, we may restrict access or request additional verification to protect your account.",
          ],
        },
        {
          heading: "3. Fan Verification and Digital Records",
          paragraphs: ["Fan verification results, Fan Passports, Stamps, miles, and Chemi affinity records are digital records used to record fan activities and provide related features within kyaa. Unless expressly stated otherwise, they do not represent cash, securities, investment products, or rights in the company, and they cannot be exchanged for cash or transferred to another member."],
        },
        {
          heading: "4. LIVE and Benefits",
          paragraphs: ["LIVE schedules, reservation and attendance methods, and the quantity, conditions, and availability period of benefits are governed by the information displayed on the relevant screen. Schedules or availability conditions may change for reasons related to a celebrity, brand, or service operations, and we will provide notice of changes where reasonably possible."],
        },
        {
          heading: "5. Miles",
          items: [
            "Members receive miles when they meet the activity conditions shown on each screen. In Chemi, when you pick a favorite and finish a saju, daily fortune, zodiac, or tarot reading for the first time that day (Korea time), members who hold that favorite's Fan Passport receive 3 miles, once per favorite per day. Game results and sharing results do not earn miles.",
            "An extra game play (Match pairs, Favorite Run) takes 10 → 30 → 50 → 100\u00a0miles per play. This applies after you use that day's (Korea time) free plays for each game. From the fourth extra play, each takes 100 miles, with no daily limit.",
            "Free plays per game each day follow the highest fan tier among your passports: Bronze 3 (also 3 without a passport), Silver 4, Gold 5, Platinum 6, Diamond 7.",
            "The Daily fortune for a date other than today takes 10 miles per date. A date you have already opened with the same favorite can be viewed again without using miles.",
            "New Year fortune monthly readings are available from December 26, 2026 to February 7, 2027 (Korea time). You can open three months free each day. From then on that day, the months you open with miles take 10 → 30 → 50 → 100\u00a0miles, and each one from the fourth takes 100 miles. After midnight Korea time, the count starts again with three free months. During this period, months you have already opened can be viewed again without using miles.",
            "Miles cannot be topped up or bought with money, exchanged for cash, or transferred to another member.",
            "Only the miles shown on screen are deducted. Miles are deducted only after the game play or fortune opens. If it does not open, no miles are deducted.",
            "The miles and conditions for each use are also shown on the screen where you use them and on the Pricing page.",
            "If we confirm a duplicate award, a calculation error, or false participation, we may correct the miles awarded in that transaction.",
          ],
        },
        {
          heading: "6. Prohibited Conduct",
          paragraphs: ["We have zero tolerance for objectionable content, including pornography, hate, incitement to violence and harassment, or for abusive users. We filter prohibited expressions in posts, comments and messages, remove or hide violating content, and restrict offending users from using the service.", "You can report objectionable content using its report action and block a user to immediately hide their content from your view. Blocks are also sent to our moderation team. Within 24 hours of receiving a report, we review it and, when a violation is confirmed, remove the offending content and restrict the offending user from using the service."],
          items: [
            "Using or trading another person's account, authentication information, or benefits without authorization",
            "Disrupting the service through automated tools, abnormal requests, or technical circumvention",
            "Manipulating fan verification or participation results, or submitting false information",
            "Infringing the rights of another user, celebrity, brand, or the company",
            "Violating applicable laws or public order",
          ],
        },
        {
          heading: "7. Changes to and Suspension of the Service",
          paragraphs: ["We may change or temporarily suspend features to improve the service, maintain security, perform maintenance, manage partnership arrangements, or address unavoidable operational circumstances. We will provide reasonable advance notice of changes that materially affect users. If advance notice is impracticable, such as during an urgent security response, we may provide notice afterward."],
        },
        {
          heading: "8. Limitation of Liability",
          paragraphs: ["Except in cases of willful misconduct or gross negligence, we are not liable for loss arising from natural disasters, communication failures, outages of external authentication, wallet, or network services, or causes attributable to the user. Nothing in this section limits liability that cannot be limited under applicable law."],
        },
        {
          heading: "9. Governing Law and Jurisdiction",
          paragraphs: ["These Terms are governed by and construed in accordance with the laws of the Republic of Korea. The parties will first attempt to resolve any dispute relating to the service through consultation. If a dispute remains unresolved, the court having jurisdiction under the Civil Procedure Act of the Republic of Korea will have exclusive jurisdiction as the court of first instance."],
        },
        {
          heading: "10. Contact",
          contact: {
            before: "For questions about the service or these Terms, contact Sallylab Inc. at ",
            email: "support@kyaa.io",
            after: ".",
          },
        },
      ],
    },

  ...additionalLocales((translationLocale) => ({
      metadataTitle: localizedMessages.m23fd78f6ad62[translationLocale],
      metadataDescription: localizedMessages.m4b060e1a4d9a[translationLocale],
      title: localizedMessages.m797c79546a11[translationLocale],
      description: localizedMessages.mafff687cb83b[translationLocale],
      sections: [
        {
          heading: localizedMessages.m41633f1be348[translationLocale],
          paragraphs: [localizedMessages.mf85d07a12a73[translationLocale]],
        },
        {
          heading: localizedMessages.m7dc3d9aecc68[translationLocale],
          items: [
            localizedMessages.m3b767a77137d[translationLocale],
            localizedMessages.mafd0b7bdeb56[translationLocale],
            localizedMessages.m3c029677522b[translationLocale],
          ],
        },
        {
          heading: localizedMessages.m2c4577cb1edd[translationLocale],
          paragraphs: [localizedMessages.mfa945b35fc18[translationLocale]],
        },
        {
          heading: localizedMessages.m6ff84b9b6ad2[translationLocale],
          paragraphs: [localizedMessages.m2466a0a8cd85[translationLocale]],
        },
        {
          heading: localizedMessages.termsMilesHeading[translationLocale],
          items: [
            localizedMessages.termsMilesEarn[translationLocale],
            localizedMessages.termsMilesExtraPlay[translationLocale],
            localizedMessages.termsMilesFreePlays[translationLocale],
            localizedMessages.termsMilesFortuneDate[translationLocale],
            localizedMessages.termsMilesNewYear[translationLocale],
            localizedMessages.termsMilesNoCash[translationLocale],
            localizedMessages.termsMilesCharge[translationLocale],
            localizedMessages.termsMilesDisplay[translationLocale],
            localizedMessages.termsMilesCorrection[translationLocale],
          ],
        },
        {
          heading: localizedMessages.m09114dc5d283[translationLocale],
          paragraphs: [localizedMessages.communitySafetyPolicy[translationLocale], localizedMessages.communitySafetyReporting[translationLocale]],
          items: [
            localizedMessages.m25cfb3586924[translationLocale],
            localizedMessages.mcfd02edd4bcc[translationLocale],
            localizedMessages.m734f6fd54a17[translationLocale],
            localizedMessages.m88be4bb35871[translationLocale],
            localizedMessages.m693f3ba837ed[translationLocale],
          ],
        },
        {
          heading: localizedMessages.m9775a3649ecf[translationLocale],
          paragraphs: [localizedMessages.mb227898283ff[translationLocale]],
        },
        {
          heading: localizedMessages.mbb61d0911642[translationLocale],
          paragraphs: [localizedMessages.m8daa4fd4a4d3[translationLocale]],
        },
        {
          heading: localizedMessages.me9967bdb6251[translationLocale],
          paragraphs: [localizedMessages.m73fa0d7a4bb7[translationLocale]],
        },
        {
          heading: localizedMessages.m7464ecc66cee[translationLocale],
          contact: {
            before: localizedMessages.m1fed95c279e9[translationLocale],
            email: "support@kyaa.io",
            after: ".",
          },
        },
      ],
    }))
},
} as const satisfies Record<LegalDocumentId, Record<FanLocale, LegalDocumentContent>>;

/**
 * ko·en 은 원문. 이용약관은 모든 언어에 번역이 있고, 몽골어는 영어 문서를 쓴다.
 * 개인정보처리방침의 2026-11-23 케미 개정은 ko·en 에만 들어가 있어, 그 밖의 언어는 번역을 채울 때까지
 * en 문서를 en 언어 표시로 보인다(요금 안내·환불 정책과 같은 방식).
 */
export function legalDocument(id: LegalDocumentId, locale: FanLocale): LegalDocumentContent {
  const translated = locale === "ko" || locale === "en" || (id === "terms" && locale !== "mn");
  const document: LegalDocumentContent = translated ? legalDocuments[id][locale] : { ...legalDocuments[id].en, lang: "en" };
  if (id !== "terms") return document;
  return {
    ...document,
    versionLink: { href: `/terms/${termsRevision.previousEffectiveDate}?locale=${locale}`, label: legalLabels[locale].previousTerms },
  };
}

export function resolveLegalLocale(value: string | string[] | undefined): FanLocale {
  return parseAppLocale(value);
}
