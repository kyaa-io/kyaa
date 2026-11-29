import { expect, it } from "vitest";
import { adClickRate, adName, adReportCsv, adReportSchema } from "./ad-report";

const row = { day: null, ad_id: "7f0c2b1a-1111-4222-8333-944455566677", advertiser: "newbrand", title: '새 "광고", 1',
  exposed_sessions: 8, clicks: 5, clicked_sessions: 3, exposed_clicked_sessions: 2 };

it("reads the report rows, including an ad with nothing recorded", () => {
  const empty = { ...row, advertiser: null, exposed_sessions: 0, clicks: 0, clicked_sessions: 0, exposed_clicked_sessions: 0 };
  expect(adReportSchema.parse([row, { ...row, day: "2026-11-27" }, empty])).toHaveLength(3);
  expect(adClickRate(row)).toBe("25.00%");
  expect(adClickRate(empty)).toBe("—");
  expect(adName(empty)).toBe('새 "광고", 1');
});

it("quotes CSV cells and keeps a formula-like title as text", () => {
  const csv = adReportCsv(["날짜"], "2026-11 합계", [row, { ...row, day: "2026-11-27", title: "=1+1" }]);
  expect(csv.split("\r\n")[1]).toBe('"2026-11 합계","newbrand","새 ""광고"", 1","7f0c2b1a-1111-4222-8333-944455566677","8","5","3","25.00%"');
  expect(csv).toContain('"\'=1+1"');
});
