import type { MetadataRoute } from "next";
import { SITE_URL } from "@/seo/metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    // Pages with noindex remain crawlable so crawlers can see the directive. The exception is /login: its returnTo (the page the visitor came from)
    // makes a new address for every screen and language, so crawlers found thousands of them, none of which is ever a search result. Google's
    // guidance for such endless address spaces is a robots.txt disallow; none of them was ever indexed, so no noindex needs to be seen.
    // No training-bot policy change; search/share bots follow this public rule.
    rules: { userAgent: "*", allow: "/", disallow: ["/api/", "/connect/", "/login"] },
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
