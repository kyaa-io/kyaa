import { z } from "zod";

const count = z.number().int().nonnegative();
/** Rows of `read_admin_ad_report`: one month total per ad (`day` null) and one row per ad and Korea-time day. */
export const adReportSchema = z.array(z.object({
  day: z.iso.date().nullable(), ad_id: z.uuid(), advertiser: z.string().nullable(), title: z.string().nullable(),
  exposed_sessions: count, clicks: count, clicked_sessions: count, exposed_clicked_sessions: count,
}));
export type AdReportRow = z.infer<typeof adReportSchema>[number];

/** Share of the visits that saw the ad and also clicked it. */
export const adClickRate = (row: AdReportRow) => row.exposed_sessions
  ? (row.exposed_clicked_sessions * 100 / row.exposed_sessions).toFixed(2) + "%" : "—";

/** An ad with nothing recorded in the month has no advertiser name; its banner title identifies it. */
export const adName = (row: AdReportRow) => [row.advertiser, row.title].filter(Boolean).join(" · ") || row.ad_id;

const cell = (value: string | number) => {
  const text = String(value);
  // A cell that starts like a formula is kept as text in spreadsheet apps.
  return `"${(/^[=+\-@]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};

export function adReportCsv(header: readonly string[], monthLabel: string, rows: readonly AdReportRow[]) {
  return [header, ...rows.map(row => [row.day ?? monthLabel, row.advertiser ?? "", row.title ?? "", row.ad_id,
    row.exposed_sessions, row.clicks, row.clicked_sessions, row.day || row.exposed_sessions ? adClickRate(row) : ""])]
    .map(line => line.map(cell).join(",")).join("\r\n");
}
