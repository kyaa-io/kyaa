import { describe, expect, it } from "vitest";
import { mapAppHref, orderedMapApps } from "./map-app-sheet";

const cafe = { name: "카페 엘리나", address: "서울 성동구 성수이로 1", lat: 37.544, lng: 127.056 };

describe("map apps", () => {
  it("starts with Naver and Kakao in Korean and with Google in every other language", () => {
    expect(orderedMapApps("ko", null)).toEqual(["naver", "kakao", "google"]);
    expect(orderedMapApps("en", null)).toEqual(["google", "naver", "kakao"]);
    expect(orderedMapApps("ja", null)).toEqual(["google", "naver", "kakao"]);
  });
  it("puts the app chosen last first and ignores a stored value that is not an app", () => {
    expect(orderedMapApps("ko", "google")).toEqual(["google", "naver", "kakao"]);
    expect(orderedMapApps("ko", "javascript:alert(1)")).toEqual(["naver", "kakao", "google"]);
  });
  it("opens only https addresses, with the place written safely", () => {
    for (const app of ["naver", "kakao", "google"] as const) for (const action of ["view", "directions"] as const) {
      const url = new URL(mapAppHref(app, action, cafe));
      expect(url.protocol).toBe("https:");
    }
    expect(mapAppHref("kakao", "view", cafe)).toBe(`https://map.kakao.com/link/map/${encodeURIComponent("카페 엘리나")},37.544,127.056`);
    expect(mapAppHref("kakao", "directions", cafe)).toContain("/link/to/");
    expect(mapAppHref("google", "directions", cafe)).toBe("https://www.google.com/maps/dir/?api=1&destination=37.544%2C127.056");
  });
  it("searches by name and address when the place has no coordinates", () => {
    const search = { name: "카페 엘리나 & Bar", address: "서울 성동구" };
    expect(mapAppHref("naver", "directions", search)).toBe(`https://map.naver.com/p/search/${encodeURIComponent("카페 엘리나 & Bar 서울 성동구")}`);
    expect(mapAppHref("kakao", "view", search)).toContain("/link/search/");
  });
});
