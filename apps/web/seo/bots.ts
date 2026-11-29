// Next 16's documented htmlLimitedBots override replaces the defaults.
// Preserve its default list and add Kakao/Telegram/search crawlers that need
// complete metadata in <head> instead of streamed tags after the body.
export const htmlLimitedBots = /[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|Slurp|DuckDuckBot|baiduspider|yandex|sogou|bitlybot|tumblr|vkShare|quora link preview|redditbot|ia_archiver|Bingbot|BingPreview|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|SkypeUriPreview|Yeti|Daumoa|Googlebot|PerplexityBot|Claude-SearchBot|googleweblight|kakao|TelegramBot|OAI-SearchBot/i;

/**
 * A crawler or link-preview fetch, for visit measurement. The metadata list above also matches "kakao", which is in
 * every KakaoTalk in-app browser (KAKAOTALK 10.x): those are people. Kakao's preview fetcher is "kakaotalk-scrap".
 */
export function isCrawlerUserAgent(userAgent: string): boolean {
  return htmlLimitedBots.test(userAgent.replace(/KAKAOTALK[ /]?\d[\d.]*/g, "")) || /bot|crawler|spider|meta-external|preview/i.test(userAgent);
}
