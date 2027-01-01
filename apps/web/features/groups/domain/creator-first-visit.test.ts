import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CREATOR_FIRST_LIKE_ATTRIBUTE, creatorFirstLikePrepaintScript, enterCreatorPage, rememberSnsEntry, snsArrivalOfRequest } from "./creator-first-visit";

const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0";
const userAgent = vi.spyOn(window.navigator, "userAgent", "get");
const enter = (over: { signedIn?: boolean; channel?: string } = {}) => enterCreatorPage({ signedIn: over.signedIn ?? false, touchChannel: () => over.channel ?? "direct" });
const newTab = () => window.sessionStorage.clear();

beforeEach(() => { window.localStorage.clear(); newTab(); window.history.replaceState({}, "", "/elina"); userAgent.mockReturnValue(SAFARI); });
afterEach(() => { window.localStorage.clear(); document.documentElement.removeAttribute(CREATOR_FIRST_LIKE_ATTRIBUTE); });

it("is a first visit from an SNS app, the marker in the address, or a social first touch", () => {
  userAgent.mockReturnValue(INSTAGRAM);
  expect(enter()).toBe(true);
  userAgent.mockReturnValue(SAFARI); window.localStorage.clear(); newTab();
  window.history.replaceState({}, "", "/elina?kyaa_browser=instagram");
  expect(enter()).toBe(true);
  window.history.replaceState({}, "", "/elina"); window.localStorage.clear(); newTab();
  expect(enter({ channel: "social" })).toBe(true);
  window.localStorage.clear(); newTab();
  rememberSnsEntry("instagram");
  expect(enter()).toBe(true);
});

it("ignores apps that are not SNS", () => {
  rememberSnsEntry("kakao");
  window.history.replaceState({}, "", "/elina?kyaa_browser=line");
  expect(enter()).toBe(false);
});

it("records the visit whatever brought it, so a later SNS visit is not a first one", () => {
  expect(enter()).toBe(false);
  rememberSnsEntry("instagram");
  expect(enter()).toBe(false); // same tab
  newTab(); rememberSnsEntry("instagram");
  expect(enter()).toBe(false); // new tab
});

it("keeps the tab's answer, and signing in ends it for good", () => {
  expect(enter({ channel: "social" })).toBe(true);
  expect(enter()).toBe(true);
  expect(enter({ signedIn: true })).toBe(false);
  expect(enter({ channel: "social" })).toBe(false);
});

it("never counts a signed-in arrival", () => {
  expect(enter({ signedIn: true, channel: "social" })).toBe(false);
  expect(enter({ channel: "social" })).toBe(false);
});

it("shows nothing when storage is blocked, and keeps only the two marks", () => {
  rememberSnsEntry("instagram"); enter();
  const values = (storage: Storage) => Array.from({ length: storage.length }, (_, index) => storage.getItem(storage.key(index)!)).sort();
  expect(values(window.sessionStorage)).toEqual(["first", "instagram"]);
  expect(values(window.localStorage)).toEqual(["1"]);
  const blocked = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => { throw new Error("blocked"); });
  expect(enter({ channel: "social" })).toBe(false);
  blocked.mockRestore();
});

// The pre-paint script answers before hydration. For every arrival below it must give the answer the hook's own reading gives.
const TOUCH_KEY = "byus.acquisition.session.v1";
const EVALUATED_KEY = "byus.acquisition.entry-evaluated.v1";
const touch = (channel: string) => JSON.stringify({ channel });
/** What `readOrCaptureTouch` hands the hook: the tab's stored touch, nothing once the entry was evaluated without one, else this request's channel. */
const hookChannel = (requestChannel: string) => {
  const stored = window.sessionStorage.getItem(TOUCH_KEY);
  if (stored) return (JSON.parse(stored) as { channel: string }).channel;
  return window.sessionStorage.getItem(EVALUATED_KEY) ? undefined : requestChannel;
};
const arrivals: Array<[string, { ua?: string; search?: string; referrer?: string; setup?: () => void }, boolean]> = [
  ["Instagram's own browser", { ua: INSTAGRAM }, true],
  ["the handoff marker", { search: "?kyaa_browser=instagram" }, true],
  ["a marker of an app that is not SNS", { search: "?kyaa_browser=kakao" }, false],
  ["utm_medium=social", { search: "?utm_medium=social" }, true],
  ["fbclid", { search: "?fbclid=abc" }, true],
  ["an Instagram referrer", { referrer: "https://l.instagram.com/" }, true],
  ["a search referrer", { referrer: "https://www.google.com/" }, false],
  ["a direct visit", {}, false],
  ["the app remembered after the marker left the address", { setup: () => rememberSnsEntry("instagram") }, true],
  ["a social first touch kept by the tab", { setup: () => window.sessionStorage.setItem(TOUCH_KEY, touch("social")) }, true],
  ["a direct first touch kept by the tab, on a social address", { search: "?utm_medium=social", setup: () => window.sessionStorage.setItem(TOUCH_KEY, touch("direct")) }, false],
  ["an entry already evaluated without a touch", { search: "?utm_medium=social", setup: () => window.sessionStorage.setItem(EVALUATED_KEY, "1") }, false],
  ["a browser that has seen a creator page", { ua: INSTAGRAM, setup: () => window.localStorage.setItem("byus.creator-page.seen.v1", "1") }, false],
  ["a tab already answered first", { setup: () => { window.localStorage.setItem("byus.creator-page.seen.v1", "1"); window.sessionStorage.setItem("byus.creator-page.visit.v1", "first"); } }, true],
  ["a tab already answered return", { ua: INSTAGRAM, setup: () => window.sessionStorage.setItem("byus.creator-page.visit.v1", "return") }, false],
];

it.each(arrivals)("answers before the first paint as the hook does after it: %s", (_name, arrival, expected) => {
  const prepare = () => {
    window.localStorage.clear(); newTab(); document.documentElement.removeAttribute(CREATOR_FIRST_LIKE_ATTRIBUTE);
    window.history.replaceState({}, "", `/elina${arrival.search ?? ""}`);
    userAgent.mockReturnValue(arrival.ua ?? SAFARI);
    arrival.setup?.();
  };
  const request = { userAgent: arrival.ua ?? SAFARI, search: arrival.search ?? "", referrer: arrival.referrer ?? "", siteOrigin: "https://kyaa.io" };
  const requestChannel = snsArrivalOfRequest(request).channel ? "social" : "direct";

  prepare();
  const hookAlone = enterCreatorPage({ signedIn: false, touchChannel: () => hookChannel(requestChannel) });
  expect(hookAlone).toBe(expected);

  prepare();
  new Function(creatorFirstLikePrepaintScript(snsArrivalOfRequest(request)))();
  expect(document.documentElement.hasAttribute(CREATOR_FIRST_LIKE_ATTRIBUTE)).toBe(expected);
  // The hook then reads the answer the script left for the tab, whatever its own inputs say.
  expect(enterCreatorPage({ signedIn: false, touchChannel: () => "direct" })).toBe(expected);
  expect(window.sessionStorage.getItem("byus.creator-page.visit.v1")).toBe(expected ? "first" : "return");
});

it("leaves the visit to the browser when the request told the server nothing about how it came", () => {
  // The browser knows an SNS referrer that the request did not carry to the server.
  new Function(creatorFirstLikePrepaintScript({ app: false, channel: false }))();
  expect(document.documentElement.hasAttribute(CREATOR_FIRST_LIKE_ATTRIBUTE)).toBe(false);
  expect(window.sessionStorage.getItem("byus.creator-page.visit.v1")).toBeNull();
  expect(enter({ channel: "social" })).toBe(true);
  expect(window.sessionStorage.getItem("byus.creator-page.visit.v1")).toBe("first");
});

it("marks nothing before the first paint when storage is blocked", () => {
  document.documentElement.removeAttribute(CREATOR_FIRST_LIKE_ATTRIBUTE);
  const blocked = vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => { throw new Error("blocked"); });
  expect(() => new Function(creatorFirstLikePrepaintScript({ app: true, channel: true }))()).not.toThrow();
  blocked.mockRestore();
  expect(document.documentElement.hasAttribute(CREATOR_FIRST_LIKE_ATTRIBUTE)).toBe(false);
});
