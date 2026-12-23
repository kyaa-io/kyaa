import { readdirSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { additionalLocales, translate } from "./messages";
import { APP_LOCALES } from "./locales";
import sourceMessages from "./source-messages.json";
import { contentMessages } from "./catalogs/features__fan_posts__ui";
import { participationCopy } from "./catalogs/features__schedules__ui__participation";
import { personalCopy } from "./catalogs/features__my__ui__personal-copy";
import { accountDeletionCopy } from "./catalogs/features__profile__ui__account-deletion";
import { discoveryCopy } from "./catalogs/features__fan_posts__discovery";
import { communityCopy } from "./catalogs/features__community";
import { feedCopy } from "./catalogs/features__fan_posts__feed";
import { fanPageNavigationCopy } from "./catalogs/features__fanpage__navigation";
import { raffleDiscoveryCopy } from "./catalogs/features__benefit__ui__raffle-discovery";
import { giftCopy } from "./catalogs/features__gifts__ui__gift-copy";
import { gggiCopy } from "./catalogs/features__fanpage__gggi";
import { fanPageBrandCopy } from "./catalogs/features__fanpage__brand";
import { leaderboardActivityCopy } from "./catalogs/features__fanpage__ui__leaderboard-activities";
import { accountDeletionCopy as deletionGuideCopy } from "@/app/account-deletion/content";
import { paginationCopy } from "./catalogs/common__pagination";
import { justNowLabel } from "./catalogs/common__relative-time";
import { customSocialCopy } from "./catalogs/components__custom-social-auth";
import { legalDocuments } from "@/components/legal-content";

import { waveDrawCopy } from "./catalogs/features__fanpage__wave-draw";
import { waveEngagementCopy } from "./catalogs/features__fanpage__wave-engagement";
import { waveFriendsCopy } from "./catalogs/features__fanpage__wave-friends";
import { waveHomeCheerCopy } from "./catalogs/features__fanpage__wave-home-cheer";
import { waveMediaCopy } from "./catalogs/features__fanpage__wave-media";
import { waveMissionsCopy } from "./catalogs/features__fanpage__wave-missions";
import { waveNavigationCopy } from "./catalogs/features__fanpage__wave-navigation";
import { wavePrivacyCopy } from "./catalogs/features__fanpage__wave-privacy";
import { waveProgramsCopy } from "./catalogs/features__fanpage__wave-programs";
import { liveSuggestionsCopy } from "./catalogs/features__live-submissions__ui";
import { rankingsSource } from "../features/rankings/ui/rankings-source";
import { publicLiveDashboardCopy } from "./catalogs/features__public-live-dashboard";

import { adminReviewLabels } from "./catalogs/components__admin__review-navigation";

const fanWebCatalogs = new Set([
  "features__content_safety__original.ts",
  "components__admin__review-navigation.ts",
  "components__admin__operator-editor.ts",
  "components__custom-social-auth.ts",
  "components__editor.ts",
  "components__fan-ui__fan-ui-copy.ts",
  "features__selected-bias.ts",
  "features__post-items.ts",
  "components__admin__notice-items-editor.ts",
  "features__groups__ui__manage-source.ts",
  "features__groups__ui__manage-form-source.ts",
  "features__groups__ui__group-apply-copy.ts",
  "features__media__gallery.ts",
  "features__group-social__reach.ts",
  "features__notification__event-review.ts",
  "features__dukjil__ui__dukjil-mission-source.ts",
  "features__dukjil__ui__dukjil-stan-source.ts",
  "features__dukjil-guide__ui__guide-detail.ts",
  "features__my__ui__my-home-copy.ts",
  "features__groups__ui__room-hub-source.ts",
  "features__passport__ui__passport-book-source.ts",
  "common__pagination.ts",
  "components__fan-ui__point-reward-burst.ts",
  "common__relative-time.ts",
  "features__fanpage__gggi.ts",
  "features__fanpage__wave-draw.ts",
  "features__fanpage__wave-engagement.ts",
  "features__fanpage__wave-friends.ts",
  "features__fanpage__wave-home-cheer.ts",
  "features__fanpage__wave-media.ts",
  "features__fanpage__wave-missions.ts",
  "features__fanpage__wave-navigation.ts",
  "features__fanpage__wave-privacy.ts",
  "features__fanpage__wave-programs.ts",
  "features__live-submissions__ui.ts",
  "features__public-live-dashboard.ts",

  "features__fan_posts__ui.ts", "features__fan_posts__discovery.ts", "features__community.ts", "features__schedules__ui__participation.ts",
  "features__my__ui__personal-copy.ts", "features__profile__ui__account-deletion.ts",
  "features__fan_posts__feed.ts", "features__fanpage__navigation.ts",
  "features__benefit__ui__raffle-discovery.ts", "features__gifts__ui__gift-copy.ts", "features__fanpage__brand.ts", "features__fanpage__ui__leaderboard-activities.ts",
  "app__account-deletion__page.ts",
  // `messages` 대신 함수로 문구를 내는 카탈로그(로케일 행 또는 로케일별 객체).
  "components__email-login.ts", "signup-raffle.ts", "signup-raffle-longform.ts", "raffle-next-steps.ts", "web-push-prompt.ts", "raffle-aftercare.ts",
]);

describe("localized messages", () => {
  it("includes every custom social login label and preserves provider placeholders in every locale", () => {
    const source = customSocialCopy("en");
    for (const locale of APP_LOCALES) {
      const copy = customSocialCopy(locale);
      expect(Object.keys(copy)).toEqual(Object.keys(source));
      for (const key of Object.keys(source) as Array<keyof typeof source>) {
        expect(copy[key].trim(), `${locale}/${key}`).not.toBe("");
        expect(copy[key].match(/\{\d+\}/g) ?? []).toEqual(source[key].match(/\{\d+\}/g) ?? []);
      }
    }
  });
  it("keeps fan web copy complete in every locale with matching placeholders", () => {
    const maps = [
      adminReviewLabels,
      ...[paginationCopy, justNowLabel, waveDrawCopy, waveEngagementCopy, waveFriendsCopy, waveHomeCheerCopy, waveMediaCopy, waveMissionsCopy, waveNavigationCopy, wavePrivacyCopy, waveProgramsCopy, liveSuggestionsCopy, publicLiveDashboardCopy].map(copy => Object.fromEntries(APP_LOCALES.map(locale => [locale, copy(locale)]))),
      contentMessages, gggiCopy, personalCopy, accountDeletionCopy, deletionGuideCopy, raffleDiscoveryCopy, giftCopy, fanPageBrandCopy, leaderboardActivityCopy, Object.fromEntries(APP_LOCALES.map(locale => [locale, participationCopy(locale)])), Object.fromEntries(APP_LOCALES.map(locale => [locale, discoveryCopy(locale)])), Object.fromEntries(APP_LOCALES.map(locale => [locale, communityCopy(locale)])), Object.fromEntries(APP_LOCALES.map(locale => [locale, feedCopy(locale)])), Object.fromEntries(APP_LOCALES.map(locale => {
      const navigation = fanPageNavigationCopy(locale);
      expect(navigation.board.feed).toBe(feedCopy(locale).feed);
      return [locale, { ...navigation.main, ...navigation.board, boardMenu: navigation.boardMenu }];
    }))];
    const strings = (value: unknown): Record<string, string> => {
      if (typeof value === "string") return { "": value };
      if (typeof value === "function") return strings(value("{name}"));
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).flatMap(([key, child]) =>
        Object.entries(strings(child)).map(([path, text]) => [`${key}.${path}`, text])));
    };
    const placeholders = (text: string) => (text.match(/\{(?:\d+|[A-Za-z]\w*)\}/g) ?? []).sort();
    for (const map of maps) {
      expect(Object.keys(map).sort()).toEqual([...APP_LOCALES].sort());
      const english = strings(map.en);
      for (const locale of APP_LOCALES) {
        const copy = strings(map[locale]);
        expect(Object.keys(copy).sort(), locale).toEqual(Object.keys(english).sort());
        for (const [key, value] of Object.entries(copy)) {
          expect(value.trim(), `${locale}/${key}`).not.toBe("");
          expect(placeholders(value), `${locale}/${key}`).toEqual(placeholders(english[key]!));
        }
      }
    }
  });
  it("reorders placeholders without interpreting values as replacement syntax or markup", () => {
    const messages = additionalLocales(() => "{1}: {0} / {0}");
    expect(translate("ja", messages, "{0}: {1}", ["$& <tag>", "名前"])).toBe("名前: $& <tag> / $& <tag>");
    expect(translate("mn", messages, "{0}: {1}", ["A", "B"])).toBe("A: B");
    expect(translate("en", messages, "{0}: {1}", ["A", "B"])).toBe("A: B");
  });

  // 카탈로그를 모두 읽는다. 전체 실행의 부하에서 기본 5초를 넘길 수 있어 한도를 따로 둔다.
  it("includes every added locale and preserves every numbered and named placeholder", { timeout: 30_000 }, async () => {
    const directory = resolve(process.cwd(), "i18n/catalogs");
    const community = legalDocuments.terms.en.sections.find(section => section.heading === "6. Prohibited Conduct");
    expect(community?.paragraphs).toHaveLength(2);
    const sources: Record<string, { en: string }> = {
      ...rankingsSource,
      ...sourceMessages,
      communitySafetyPolicy: { en: community!.paragraphs![0]! },
      communitySafetyReporting: { en: community!.paragraphs![1]! },
      // components/onchain/onchain-public-page.tsx의 en 원문(직접 지은 키라 source-messages.json에 없다).
      onchainUpdating: { en: "Updating" },
      // features/quiz/ui/quiz-result-screen.tsx의 en 원문(같은 이유).
      quizLearnMore: { en: "Learn more" },
    };
    const expectedLocales = APP_LOCALES.filter(locale => locale !== "ko" && locale !== "en" && locale !== "mn");
    const placeholders = (text: string) => (text.match(/\{(?:\d+|[A-Za-z]\w*)\}/g) ?? []).sort();
    const seen = new Set<string>();
    for (const filename of readdirSync(directory).filter(name => name.endsWith(".ts") && !fanWebCatalogs.has(name))) {
      const name = filename.slice(0, -3);
      const { messages: catalog } = await import(`./catalogs/${name}.ts`) as { messages: Record<string, Record<string, string>> };
      for (const [key, messages] of Object.entries(catalog)) {
        expect(sources[key], `${filename}: ${key} has a source`).toBeDefined();
        expect(seen.has(key), `${key} is unique`).toBe(false);
        seen.add(key);
        expect(Object.keys(messages), key).toEqual(expectedLocales);
        for (const locale of expectedLocales) {
          expect(messages[locale].trim(), `${filename}: ${key}/${locale}`).not.toBe("");
          expect(placeholders(messages[locale]), `${key}/${locale}`).toEqual(placeholders(sources[key].en));
          if (locale === "ru") {
            const ordinarySource = sources[key].en.replace(/\{(?:\d+|[A-Za-z]\w*)\}|KakaoTalk ID|Instagram LIVE|Live Insight|KYAA WAVE|Fan Passport|Passport|Stamp|CHZZK|LIVE|KST|EN \/ KO|kyaa/g, "").trim();
            if (/[A-Za-z]{2}/.test(ordinarySource)) expect(messages[locale], `${key} has Russian copy rather than English fallback`).toMatch(/[А-Яа-яЁё]/);
          }
        }
      }
    }
    expect([...seen].sort()).toEqual(Object.keys(sources).sort());
  });
});
