import { REMINDER_FOOTERS, REMINDER_LOCALES, REMINDER_MESSAGES, type ReminderKind, type ReminderLocale } from "./event-reminder-mail-copy.js";

/** Where each reminder kind's button goes. */
const REMINDER_PATHS: Record<ReminderKind, { path: string; category: string }> = {
  raffle_attendance: { path: "/s/raffle", category: "KYAA RAFFLE" },
};

// Same legal sender line as other kyaa advertising mail (packages/chemi-maintenance/chemi-mail-worker.ts).
const SENDER_INFO = "주식회사 셀리랩 · 대표 김보석 · 사업자등록번호 736-86-03473 · 서울 강남구 도산대로28길 46, 6·7층 · support@kyaa.io";
const INSTAGRAM_URL = "https://www.instagram.com/kyaa_app/";
const FONT = "font-family:Pretendard,'Apple SD Gothic Neo','Malgun Gothic',Arial,Helvetica,sans-serif;";

export interface ReminderMailInput {
  kind: ReminderKind;
  /** The member's site language; anything else gets English. */
  locale: string;
  /** Shared UTM campaign, also the campaign key. */
  campaign: string;
  origin: string;
  closesAt: string;
  daysLeft: number;
  unsubscribeUrl: string;
  logoSrc: string;
}

export function reminderLocale(value: string): ReminderLocale {
  return (REMINDER_LOCALES as readonly string[]).includes(value) ? value as ReminderLocale : "en";
}

function reminderUrl(origin: string, path: string, campaign: string, content: string, locale: ReminderLocale): string {
  const url = new URL(path, origin);
  url.search = new URLSearchParams({ utm_source: "email", utm_medium: "reminder", utm_campaign: campaign, utm_content: content, locale }).toString();
  return url.href;
}

function escapeHtml(value: string): string {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function renderEventReminderMail(input: ReminderMailInput): { subject: string; html: string; text: string } {
  const locale = reminderLocale(input.locale);
  const message = REMINDER_MESSAGES[input.kind][locale];
  const footer = REMINDER_FOOTERS[locale];
  const { path, category } = REMINDER_PATHS[input.kind];
  const closes = new Date(input.closesAt);
  // Thai defaults to the Buddhist calendar; the site shows Gregorian years.
  const date = new Intl.DateTimeFormat(`${locale}-u-ca-gregory`, { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" }).format(closes);
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Seoul", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(closes);
  const closing = message.closes.replace("{date}", date).replace("{time}", time)
    .replace("{dday}", input.daysLeft > 0 ? `D-${input.daysLeft}` : "D-DAY");
  const button = reminderUrl(input.origin, path, input.campaign, "cta", locale);
  const home = reminderUrl(input.origin, "/", input.campaign, "footer", locale);
  const settings = new URL(`/settings?locale=${locale}`, input.origin).href;
  const body = [message.action, message.condition, closing];
  // keep-all keeps Korean words whole; in Japanese or Chinese it would stop lines from wrapping at all.
  const wordBreak = locale === "ko" ? "word-break:keep-all;" : "";
  // Advertising mail starts its subject with the Korean mark whatever the language.
  const subject = `(광고) ${message.title}`;
  const link = (href: string, label: string) => `<a href="${escapeHtml(href)}" style="color:#666666;text-decoration:underline;">${escapeHtml(label)}</a>`;

  const html = `<!doctype html>
<html lang="${locale}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width,initial-scale=1">
    <meta name="x-apple-disable-message-reformatting">
    <title>${escapeHtml(message.title)}</title>
    <style>@media only screen and (max-width:480px){.email-title{font-size:28px!important;line-height:36px!important;}.email-pad{padding-left:24px!important;padding-right:24px!important;}}</style>
  </head>
  <body style="margin:0;padding:0;background-color:#f2f2f2;color:#111111;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background-color:#f2f2f2;"><tr><td align="center">
      <!--[if mso]><table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;max-width:600px;background-color:#ffffff;">
        <tr><td align="center" style="padding:18px 24px 20px;"><img src="${escapeHtml(input.logoSrc)}" alt="kyaa" width="120" height="49" style="display:block;width:120px;height:49px;border:0;"></td></tr>
        <tr><td class="email-pad" style="padding:10px 36px 26px;">
          <div style="${FONT}font-size:14px;line-height:20px;font-weight:800;letter-spacing:2px;color:#ff0a78;">${escapeHtml(category)}</div>
          <h1 class="email-title" style="margin:12px 0 0;${FONT}font-size:36px;line-height:45px;font-weight:700;letter-spacing:-1px;color:#000000;${wordBreak}overflow-wrap:anywhere;">${escapeHtml(message.title)}</h1>
          ${body.map((line) => `<p style="margin:12px 0 0;${FONT}font-size:18px;line-height:27px;color:#3f3f3f;${wordBreak}overflow-wrap:anywhere;">${escapeHtml(line)}</p>`).join("\n          ")}
        </td></tr>
        <tr><td class="email-pad" style="padding:0 36px 30px;">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width:100%;background-color:#ff0a78;border-radius:8px;"><tr><td align="center">
            <a href="${escapeHtml(button)}" style="display:block;padding:16px 20px;${FONT}font-size:20px;line-height:28px;font-weight:700;color:#ffffff;text-decoration:none;">${escapeHtml(message.button)}</a>
          </td></tr></table>
        </td></tr>
        <tr><td class="email-pad" style="padding:20px 36px;border-top:1px solid #eeeeee;${FONT}font-size:14px;line-height:22px;color:#3f3f3f;text-align:center;${wordBreak}overflow-wrap:anywhere;">
          <div>${escapeHtml(footer.luckyDraw)}</div>
          <div style="padding-top:8px;">${link(home, footer.home)} · ${link(INSTAGRAM_URL, `${footer.instagram} @kyaa_app`)}</div>
        </td></tr>
        <tr><td class="email-pad" style="padding:16px 36px 20px;border-top:1px solid #eeeeee;${FONT}font-size:13px;line-height:20px;color:#666666;text-align:center;${wordBreak}overflow-wrap:anywhere;">
          <div>${escapeHtml(footer.adNotice)}</div>
          <div style="padding-top:7px;">${link(settings, footer.settings)} · ${link(input.unsubscribeUrl, footer.unsubscribe)}</div>
          <div style="padding-top:7px;">${escapeHtml(SENDER_INFO)}</div>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr></table>
  </body>
</html>`;

  const text = [
    message.title, "", ...body, "", `${message.button}: ${button}`, "",
    footer.luckyDraw, `${footer.home}: ${home}`, `${footer.instagram} @kyaa_app: ${INSTAGRAM_URL}`, "",
    footer.adNotice, `${footer.settings}: ${settings}`, `${footer.unsubscribe}: ${input.unsubscribeUrl}`, SENDER_INFO,
  ].join("\n");

  return { subject, html, text };
}
