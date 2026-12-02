import { describe, expect, it } from "vitest";
import { accountDeletionCopy } from "./account-deletion/content";
import { followEvent } from "./follow/follow-event";

// kyaa is a web service. Copy a visitor reads must not say it is an app.
const APP_WORDS = /\b(?:the app|an app|app store|google play)\b|앱(?:에서|을|이)/i;

describe("kyaa is not described as an app", () => {
  it("account deletion steps send people to kyaa, not an app", () => {
    for (const copy of [accountDeletionCopy.ko, accountDeletionCopy.en]) {
      for (const text of [copy.appRequest, copy.emailRequest]) expect(text).not.toMatch(APP_WORDS);
    }
  });
  it("the X post text does not call kyaa an app", () => {
    for (const locale of ["ko", "en"] as const) expect(followEvent.copy[locale].postText).not.toMatch(APP_WORDS);
  });
});
