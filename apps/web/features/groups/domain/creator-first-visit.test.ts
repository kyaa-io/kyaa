import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { enterCreatorPage, rememberSnsEntry } from "./creator-first-visit";

const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const INSTAGRAM = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 360.0.0";
const userAgent = vi.spyOn(window.navigator, "userAgent", "get");
const enter = (over: { signedIn?: boolean; channel?: string } = {}) => enterCreatorPage({ signedIn: over.signedIn ?? false, touchChannel: () => over.channel ?? "direct" });
const newTab = () => window.sessionStorage.clear();

beforeEach(() => { window.localStorage.clear(); newTab(); window.history.replaceState({}, "", "/elina"); userAgent.mockReturnValue(SAFARI); });
afterEach(() => window.localStorage.clear());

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
  const blocked = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new Error("blocked"); });
  expect(enter({ channel: "social" })).toBe(false);
  blocked.mockRestore();
});
