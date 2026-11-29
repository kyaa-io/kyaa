import { APP_LOCALES } from "@/i18n/locales";
import { describe, expect, it } from "vitest";

import { renderToStaticMarkup } from "react-dom/server";

import { concertStructuredData, creatorEntityType, faqStructuredData, homeStructuredData, liveEventStructuredData, noticeStructuredData, profileStructuredData, serializeStructuredData } from "./structured-data";
import { StructuredDataScript } from "./structured-data-script";

describe("public structured data", () => {
  it("connects one stable WebSite identity to the confirmed kyaa operator", () => {
    const data = homeStructuredData();
    const organization = data["@graph"][0];
    const website = data["@graph"][1];

    expect(organization).toMatchObject({
      "@type": "Organization",
      "@id": "https://kyaa.io/#organization",
      name: "Sallylab Inc.",
      url: "https://kyaa.io/",
      email: "support@kyaa.io",
      logo: "https://kyaa.io/kyaa-app-icon-512.png",
      brand: { "@type": "Brand", name: "kyaa", url: "https://kyaa.io/" },
      parentOrganization: {
        "@type": "Organization",
        name: "KYAA Inc.",
        address: {
          "@type": "PostalAddress",
          addressLocality: "Whitestone, Queens",
          addressRegion: "NY",
          addressCountry: "USA",
        },
      },
    });
    expect(JSON.stringify(organization.parentOrganization)).not.toMatch(/postalCode|streetAddress|EIN|taxID/i);
    expect(organization.sameAs).toEqual([
      "https://www.instagram.com/kyaa_app/",
      "https://x.com/kyaa_app",
      "https://www.threads.com/@kyaa_app",
      "https://t.me/Kyaa_Official",
    ]);
    expect(website).toEqual({
      "@type": "WebSite",
      "@id": "https://kyaa.io/#website",
      url: "https://kyaa.io/",
      name: "kyaa",
      alternateName: ["KYAA", "Kyaa", "꺄", "꺄(Kyaa)"],
      inLanguage: [...APP_LOCALES],
      publisher: { "@id": "https://kyaa.io/#organization" },
    });
  });

  it("maps only the visible questions and answers into FAQPage data", () => {
    const data = faqStructuredData([
      { question: "Is a reservation an entry?", answer: "No. Enter separately." },
    ]);
    expect(data.mainEntity).toEqual([{
      "@type": "Question",
      name: "Is a reservation an entry?",
      acceptedAnswer: { "@type": "Answer", text: "No. Enter separately." },
    }]);
  });

  it("serializes JSON-LD without allowing a closing script tag", () => {
    const serialized = serializeStructuredData({ text: "</script><script>alert(1)</script>\u2028next" });
    expect(serialized).not.toContain("<");
    expect(serialized).toContain("\\u003c/script>");
    expect(serialized).toContain("\\u2028next");
    expect(JSON.parse(serialized)).toEqual({ text: "</script><script>alert(1)</script>\u2028next" });
  });

  it("describes a creator page with only the values the page shows", () => {
    const data = profileStructuredData({
      path: "/elina", locale: "en", name: "Elina", summary: "Singer and streamer.", type: "Person",
      image: "/images/celebrities/elina/hero.jpg",
      links: ["https://www.youtube.com/@elina", "https://www.youtube.com/@elina", "http://insecure.example/x", "javascript:alert(1)", "https://user:pw@example.com/", null, undefined, "not a url"],
    });
    expect(data).toEqual({
      "@context": "https://schema.org",
      "@type": "ProfilePage",
      url: "https://kyaa.io/elina?locale=en",
      name: "Elina | kyaa",
      inLanguage: "en",
      isPartOf: { "@id": "https://kyaa.io/#website" },
      mainEntity: {
        "@type": "Person", name: "Elina", description: "Singer and streamer.",
        image: "https://kyaa.io/images/celebrities/elina/hero.jpg", url: "https://kyaa.io/elina?locale=en",
        sameAs: ["https://www.youtube.com/@elina"],
      },
    });
    expect(JSON.stringify(data)).not.toMatch(/fanCount|utm_|ticket/i);
  });

  it("types a creator by role: a brand is an Organization, a verified music group a MusicGroup, anyone else a Person", () => {
    expect(creatorEntityType({ slug: "runmusic", roles: ["brand"] })).toBe("Organization");
    for (const slug of ["nchive", "wena", "ensemble-patchwork"]) expect(creatorEntityType({ slug, roles: ["idol"] })).toBe("MusicGroup");
    expect(creatorEntityType({ slug: "elina", roles: ["creator"] })).toBe("Person");
    expect(creatorEntityType({ slug: "solo-idol", roles: ["idol"] })).toBe("Person");
    expect(profileStructuredData({ path: "/wena", locale: "en", name: "We;Na", summary: "", type: "MusicGroup", links: [] }).mainEntity["@type"]).toBe("MusicGroup");
  });

  it("drops empty optional values", () => {
    const data = profileStructuredData({ path: "/shop", locale: "ko", name: "샵", summary: "", type: "Organization", links: [] });
    expect(data.mainEntity).toEqual({ "@type": "Organization", name: "샵", url: "https://kyaa.io/shop?locale=ko" });
  });

  it("describes a LIVE detail page as an online event located on the page itself", () => {
    const data = liveEventStructuredData({
      slug: "elina-spring", locale: "ko", title: "엘리나 봄 LIVE", description: "함께 봐요.",
      startsAt: "2026-12-05T11:00:00.000Z", endsAt: "2026-12-05T12:00:00.000Z", status: "scheduled",
      image: "https://cdn.example.com/hero.webp", performer: { name: "엘리나", slug: "elina", type: "Person" },
    });
    expect(data).toMatchObject({
      "@type": "Event", name: "엘리나 봄 LIVE", startDate: "2026-12-05T11:00:00.000Z", endDate: "2026-12-05T12:00:00.000Z",
      eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
      location: { "@type": "VirtualLocation", url: "https://kyaa.io/live/elina-spring?locale=ko" },
      performer: { "@type": "Person", name: "엘리나", url: "https://kyaa.io/elina?locale=ko" },
      organizer: { "@id": "https://kyaa.io/#organization", name: "Sallylab Inc." },
    });
    expect(liveEventStructuredData({ slug: "x", locale: "en", title: "t", description: "d", startsAt: "2026-12-05T11:00:00Z", endsAt: null, status: "cancelled", performer: { name: "n", slug: "n", type: "Person" } }))
      .toMatchObject({ eventStatus: "https://schema.org/EventCancelled" });
    expect(liveEventStructuredData({ slug: "x", locale: "en", title: "t", description: "d", startsAt: "2026-12-05T11:00:00Z", endsAt: null, status: "live", performer: { name: "n", slug: "n", type: "Person" } }))
      .not.toHaveProperty("endDate");
  });

  it("gives a concert every property Google requires for an Event, with the venue line as written", () => {
    const input = {
      scheduleId: "e9c10000-0000-4000-8000-000000000001", locale: "ko" as const, title: "고음악 정기 연주회", description: "프로그램 안내",
      startsAt: "2026-12-05T10:00:00+00:00", endsAt: "2026-12-05T12:00:00+00:00", cancelled: false, venue: " 서울 예술의전당 리사이틀홀 ",
      performer: { name: "앙상블 패치워크", slug: "ensemble-patchwork", type: "MusicGroup" as const },
    };
    const data = concertStructuredData(input)!;
    // https://developers.google.com/search/docs/appearance/structured-data/event : name, startDate, location, location.address.
    expect(data.name).toBeTruthy();
    expect(data.startDate).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/);
    expect(data.location).toEqual({ "@type": "Place", name: "서울 예술의전당 리사이틀홀", address: { "@type": "PostalAddress", name: "서울 예술의전당 리사이틀홀" } });
    expect(data).toMatchObject({
      "@context": "https://schema.org", "@type": "Event", endDate: "2026-12-05T12:00:00+00:00", description: "프로그램 안내",
      url: "https://kyaa.io/live/calendar/schedules/e9c10000-0000-4000-8000-000000000001?locale=ko",
      eventStatus: "https://schema.org/EventScheduled", eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      performer: { "@type": "MusicGroup", name: "앙상블 패치워크", url: "https://kyaa.io/ensemble-patchwork?locale=ko" },
    });
    expect(Object.keys(data)).not.toEqual(expect.arrayContaining(["organizer"]));
    expect(data).not.toHaveProperty("offers");
    expect(concertStructuredData({ ...input, cancelled: true })).toMatchObject({ eventStatus: "https://schema.org/EventCancelled" });
    expect(concertStructuredData({ ...input, description: "" })).not.toHaveProperty("description");
    expect(concertStructuredData({ ...input, venue: "   " })).toBeNull();
  });

  it("describes a notice with its title and date only, never the body", () => {
    const data = noticeStructuredData({ slug: "service-guide", locale: "ko", title: "서비스 안내", publishedAt: "2026-11-01T00:00:00+09:00" });
    expect(data).toMatchObject({
      "@type": "Article", headline: "서비스 안내", datePublished: "2026-11-01T00:00:00+09:00", inLanguage: "ko",
      url: "https://kyaa.io/notices/service-guide?locale=ko", mainEntityOfPage: "https://kyaa.io/notices/service-guide?locale=ko",
      publisher: { "@id": "https://kyaa.io/#organization" },
    });
    expect(Object.keys(data)).not.toContain("articleBody");
  });

  it("renders one escaped JSON-LD script with a stable id", () => {
    const html = renderToStaticMarkup(<StructuredDataScript id="byus-test" data={{ name: "</script>x" }} />);
    expect(html).toBe('<script id="byus-test" type="application/ld+json">{"name":"\\u003c/script>x"}</script>');
  });
});
