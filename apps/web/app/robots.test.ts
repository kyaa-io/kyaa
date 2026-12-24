import { expect, it } from "vitest";

import robots from "./robots";

it("keeps crawlers off the login address space and the API, and leaves noindex pages crawlable", () => {
  const { rules } = robots();
  const disallow = (Array.isArray(rules) ? rules[0] : rules)?.disallow;
  expect(disallow).toEqual(["/api/", "/connect/", "/login"]);
  // /live/calendar months must stay crawlable: a robots.txt block would keep the already indexed month pages in search.
  expect(disallow).not.toContain("/live/calendar");
});
