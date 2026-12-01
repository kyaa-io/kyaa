import { raffleLlmsSection } from "./raffle";

const BRAND = "꺄(Kyaa)"; // hangul-ok: 상표 '꺄'(llms.txt의 한국어 브랜드 이름)
const KOREAN_TERMS = { mileage: "마일리지", tier: "등급" } as const; // hangul-ok: llms.txt가 알리는 한국어 용어

/** The /llms.txt document. A current event's section is written per request, so it leaves by itself when entries close. */
export function llmsText(now: number, raffleOpen: boolean): string {
  return `# ${BRAND}

> Kyaa is a fan platform operated by Sallylab Inc. Fans can discover creators and LIVE schedules, reserve a spot, and record participation in a Fan Passport. The Korean brand name is ${BRAND}.

## Public information

- [Korean home](https://kyaa.io/?locale=ko): Service introduction and public content.
- [English home](https://kyaa.io/?locale=en): Service introduction in English.
- [Service guide](https://kyaa.io/guide?locale=en): How to use Kyaa and frequently asked questions.
- [Sitemap](https://kyaa.io/sitemap.xml): Public canonical URLs and language alternatives.

- [Fan pages](https://kyaa.io/pages/groups?locale=en): Browse listed creators and follow their public fan pages. The address of each listed fan page is in the sitemap.
- [Concerts and schedules](https://kyaa.io/live/calendar?locale=en): Find dates and official sources.
- [Today’s rankings](https://kyaa.io/?locale=en#home-ranking): Compare the fan activity shown on the home leaderboard.

${raffleOpen ? raffleLlmsSection(now) : ""}## Revamp terminology

- Mileage (${KOREAN_TERMS.mileage}, M) is the name for fan points. One existing point equals one M.
- Fan tier (${KOREAN_TERMS.tier}) is per creator. Under the revamp, cumulative stamps determine the tier from Bronze through Diamond, with true-fan status required from Gold onward.

## Official channels

- [Instagram](https://www.instagram.com/kyaa_app/)
- [X](https://x.com/kyaa_app)
- [Threads](https://www.threads.com/@kyaa_app)
- [Telegram](https://t.me/Kyaa_Official)

Contact: support@kyaa.io. Supported locales: ko, en, ja, zh-Hans, zh-Hant, es, id, vi, th, pt, fr, ru. Use each page's locale parameter to select its language. Reservations, attendance and benefit entries are distinct actions; consult the current event's public conditions.
`;
}
