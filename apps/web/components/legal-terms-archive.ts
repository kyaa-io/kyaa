import type { LegalDocumentContent } from "./legal-content";

/**
 * 2026-11-23 시행 이용약관(개정 전). 게시했던 글을 그대로 보관한다 — 고치지 않는다.
 * 이 판은 한국어·영어로만 게시했고 다른 언어에는 영어 문서를 보였다.
 */
export const previousTerms: Record<"ko" | "en", LegalDocumentContent> = {
    ko: {
      metadataTitle: "이용약관 | kyaa",
      metadataDescription: "kyaa 서비스 이용약관",
      title: "이용약관",
      description: "이 약관은 Sallylab Inc.가 제공하는 kyaa 서비스의 이용 조건과 회사 및 이용자의 권리와 책임을 정합니다.",
      effectiveDate: "시행일: 2026년 11월 23일",
      sections: [
        {
          heading: "1. 약관의 목적과 적용",
          paragraphs: ["이 약관은 kyaa 웹·앱과 이에 연결된 팬 인증, LIVE 참여, Fan Passport, Stamp, 포인트, 케미(사주·운세·별자리·타로·게임), 혜택 및 알림 기능에 적용됩니다. 이용자는 앱에 가입하거나 로그인하기 전에 이 약관과 개인정보처리방침에 동의해야 합니다."],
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
          paragraphs: ["팬 인증 결과, Fan Passport, Stamp, 포인트와 케미의 친밀 기록은 kyaa 안에서 팬 활동을 기록하고 관련 기능을 제공하기 위한 디지털 기록입니다. 별도의 명시가 없는 한 현금, 증권, 투자 상품 또는 회사에 대한 권리를 의미하지 않으며, 현금으로 바꾸거나 다른 회원에게 넘길 수 없습니다."],
        },
        {
          heading: "4. LIVE와 혜택",
          paragraphs: ["LIVE 일정, 예약, 출석 방식과 혜택의 수량·조건·기간은 각 화면에 표시된 안내를 따릅니다. 셀럽, 브랜드 또는 운영상 사유로 일정이나 제공 조건이 변경될 수 있으며, 회사는 가능한 범위에서 변경 내용을 안내합니다."],
        },
        {
          heading: "5. 포인트",
          items: [
            "회원은 각 화면에 표시된 활동 조건을 채우면 포인트를 받습니다. 케미에서는 최애를 골라 사주·오늘의 운세·별자리·타로 풀이를 그날(한국 시간 기준) 처음 마치면, 그 최애의 Fan Passport를 가진 회원에게 최애마다 하루 한 번 3P를 지급합니다. 게임 결과와 결과 공유에는 포인트를 지급하지 않습니다.",
            "케미에서는 게임 추가 판(한 판 20P, 게임마다 하루 무료 판을 다 한 뒤 하루 3판까지)과 오늘이 아닌 날짜의 운세(날짜마다 10P)에 포인트를 쓸 수 있습니다. 사용처별 포인트와 하루 한도는 사용 화면과 요금 안내에 표시합니다.",
            "포인트는 돈으로 충전하거나 살 수 없고, 현금으로 바꾸거나 다른 회원에게 넘길 수 없습니다.",
            "포인트는 게임 추가 판이나 다른 날짜의 운세가 열린 뒤에만 차감하고, 열리지 않으면 차감하지 않습니다.",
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
    en: {
      metadataTitle: "Terms of Use | kyaa",
      metadataDescription: "kyaa Terms of Use",
      title: "Terms of Use",
      description: "These Terms of Use set out the conditions for using the kyaa service provided by Sallylab Inc. and the rights and responsibilities of the company and its users.",
      effectiveDate: "Effective date: November 23, 2026",
      sections: [
        {
          heading: "1. Purpose and Scope",
          paragraphs: ["These Terms apply to the kyaa web and app services and their connected fan verification, LIVE participation, Fan Passport, Stamp, points, Chemi (saju, fortune, zodiac, tarot, and games), benefit, and notification features. Before registering or logging in to the app, you must agree to these Terms and the Privacy Policy."],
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
          paragraphs: ["Fan verification results, Fan Passports, Stamps, points, and Chemi affinity records are digital records used to record fan activities and provide related features within kyaa. Unless expressly stated otherwise, they do not represent cash, securities, investment products, or rights in the company, and they cannot be exchanged for cash or transferred to another member."],
        },
        {
          heading: "4. LIVE and Benefits",
          paragraphs: ["LIVE schedules, reservation and attendance methods, and the quantity, conditions, and availability period of benefits are governed by the information displayed on the relevant screen. Schedules or availability conditions may change for reasons related to a celebrity, brand, or service operations, and we will provide notice of changes where reasonably possible."],
        },
        {
          heading: "5. Points",
          items: [
            "Members receive points when they meet the activity conditions shown on each screen. In Chemi, when you pick a favorite and finish a saju, daily fortune, zodiac, or tarot reading for the first time that day (Korea time), members who hold that favorite's Fan Passport receive 3P, once per favorite per day. Game results and sharing results do not earn points.",
            "In Chemi, points can be used for extra game plays (20P per play, up to 3 per game per day after that day's free plays) and for the fortune of a date other than today (10P per date). Point values and daily limits are shown on the screen where you use them and on the Pricing page.",
            "Points cannot be topped up or bought with money, exchanged for cash, or transferred to another member.",
            "Points are deducted only after the extra game play or the fortune for another date opens. If it does not open, no points are deducted.",
            "If we confirm a duplicate award, a calculation error, or false participation, we may correct the points awarded in that transaction.",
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
};
