import { expect, it } from "vitest";
import { homeTopBanner } from "./home-top-banner";

it("keeps the slot under the ranking empty until the setting says jjinfan100", () => {
  expect(homeTopBanner({})).toBe("none");
  expect(homeTopBanner({ KYAA_HOME_TOP_BANNER: "other" })).toBe("none");
  expect(homeTopBanner({ KYAA_HOME_TOP_BANNER: " jjinfan100 " })).toBe("jjinfan100");
});
