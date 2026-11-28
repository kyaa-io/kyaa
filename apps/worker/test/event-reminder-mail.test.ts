import type { SendEmailCommandInput } from "@aws-sdk/client-sesv2";
import { describe, expect, it, vi } from "vitest";
import { APP_LOCALES } from "../../web/i18n/locales.js";
import { REMINDER_FOOTERS, REMINDER_LOCALES, REMINDER_MESSAGES } from "../src/event-reminder-mail-copy.js";
import { renderEventReminderMail } from "../src/event-reminder-mail-template.js";
import { drainEventReminderMail, runEventReminderMailOnce, type ReminderMailConfig } from "../src/event-reminder-mail.js";
import type { NotificationWorkerEnv } from "../src/notification-env.js";

// Shape returned by claim_event_reminder_mail on a database with every migration applied.
const claim = {
  id: "c7297aac-90c6-4056-a18c-87699f9a8e22", token: "18a689fb-8e87-40be-aca2-f89ed64eb27d",
  campaign: "raffle-1125-d1", kind: "raffle_attendance", destination: "member@reminder-fixture.kyaa.io",
  locale: "ko", closesAt: "2026-12-13T23:59:59.999+09:00", daysLeft: 14,
};

function harness(rows: unknown[], send: () => Promise<{ MessageId?: string }> = async () => ({ MessageId: "ses-1" })) {
  const sent: SendEmailCommandInput[] = [];
  const finished: Record<string, unknown>[] = [];
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    if (name === "claim_event_reminder_mail") return rows.shift() ?? null;
    finished.push(args);
    return true;
  });
  const config: ReminderMailConfig = {
    client: { send: async (command) => { sent.push(command.input); return send(); } },
    fromEmail: "notifications@kyaa.io", origin: "https://kyaa.io", unsubscribeSecret: "s".repeat(48),
    feedback: { configurationSetName: "byus-notification-prod", environment: "prod" },
  };
  return { rpc, config, sent, finished };
}

describe("event reminder mail", () => {
  it("sends the claimed member one advertising mail with one-click unsubscribe and records the SES id", async () => {
    const { rpc, config, sent, finished } = harness([claim]);
    await expect(drainEventReminderMail(rpc, config)).resolves.toBe(1);
    expect(finished).toEqual([{ p_id: claim.id, p_token: claim.token, p_provider_message_id: "ses-1" }]);
    const [mail] = sent;
    expect(mail?.Destination?.ToAddresses).toEqual([claim.destination]);
    expect(mail?.ConfigurationSetName).toBe("byus-notification-prod");
    expect(mail?.Content?.Simple?.Subject?.Data).toBe("(광고) 오늘 출석하면 래플 당첨 기회 +1");
    expect(mail?.Content?.Simple?.Headers?.map((header) => header.Name)).toEqual(["List-Unsubscribe", "List-Unsubscribe-Post"]);
    expect(mail?.Content?.Simple?.Attachments?.map((attachment) => attachment.ContentId)).toEqual(["byus-logo"]);
    const html = mail?.Content?.Simple?.Body?.Html?.Data ?? "";
    expect(html).toContain("https://kyaa.io/s/raffle?utm_source=email&amp;utm_medium=reminder&amp;utm_campaign=raffle-1125-d1&amp;utm_content=cta&amp;locale=ko");
    expect(html).toContain("https://kyaa.io/email/unsubscribe?t=v1.");
    expect(html).toContain("(D-14)");
  });

  it("reports a self-stopped campaign as a failed queue and sends nothing", async () => {
    const { rpc, config, sent } = harness([{ stopped: "raffle-1125-d1", reason: "bounce_rate" }]);
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(drainEventReminderMail(rpc, config)).rejects.toThrow("EVENT_REMINDER_STOPPED");
    expect(sent).toEqual([]);
    expect(log.mock.calls[0]?.[0]).toContain("bounce_rate");
    log.mockRestore();
  });

  it("records a refused send as failed, stops the tick and keeps the address out of the log", async () => {
    const { rpc, config, finished } = harness([claim, claim], async () => {
      throw Object.assign(new Error(`rejected ${claim.destination}`), { name: "MessageRejected" });
    });
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(drainEventReminderMail(rpc, config)).resolves.toBe(0);
    expect(finished).toEqual([{ p_id: claim.id, p_token: claim.token, p_provider_message_id: null }]);
    expect(rpc).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(log.mock.calls)).not.toContain(claim.destination);
    log.mockRestore();
  });

  it("claims nobody without an unsubscribe key or near the Lambda time limit", async () => {
    const missing = harness([claim]);
    await expect(drainEventReminderMail(missing.rpc, { ...missing.config, unsubscribeSecret: undefined })).rejects.toThrow("EMAIL_UNSUBSCRIBE_SECRET_MISSING");
    expect(missing.rpc).not.toHaveBeenCalled();
    const late = harness([claim]);
    await expect(drainEventReminderMail(late.rpc, late.config, () => 30_000)).resolves.toBe(0);
    expect(late.rpc).not.toHaveBeenCalled();
  });

  it("stays off without SES delivery feedback", async () => {
    await expect(runEventReminderMailOnce({} as NotificationWorkerEnv, undefined, undefined)).resolves.toBe(0);
  });

  it("covers every site language with the closing day, one button and the kyaa footer", () => {
    expect([...REMINDER_LOCALES].sort()).toEqual([...APP_LOCALES].sort());
    for (const locale of APP_LOCALES) {
      const mail = renderEventReminderMail({
        kind: "raffle_attendance", locale, campaign: "raffle-1125-d1", origin: "https://kyaa.io",
        closesAt: claim.closesAt, daysLeft: 0, unsubscribeUrl: "https://kyaa.io/email/unsubscribe?t=x", logoSrc: "cid:byus-logo",
      });
      expect(mail.subject, locale).toBe(`(광고) ${REMINDER_MESSAGES.raffle_attendance[locale].title}`);
      expect(mail.text, locale).toContain("D-DAY");
      expect(mail.text, locale).toContain("23:59");
      expect(mail.text, locale).toContain("2026");
      expect(mail.text, locale).not.toMatch(/\{(date|time|dday)\}|2569/u);
      expect(mail.text.match(/utm_content=cta/gu), locale).toHaveLength(1);
      expect(mail.text, locale).toContain(REMINDER_FOOTERS[locale].luckyDraw);
      expect(mail.text, locale).toContain("@kyaa_app: https://www.instagram.com/kyaa_app/");
      expect(mail.text, locale).toContain(REMINDER_FOOTERS[locale].adNotice);
      expect(mail.text, locale).toContain("수신 거부");
      expect(mail.text, locale).toContain("736-86-03473");
    }
    const fallback = renderEventReminderMail({
      kind: "raffle_attendance", locale: "de", campaign: "raffle-1125-d1", origin: "https://kyaa.io",
      closesAt: claim.closesAt, daysLeft: 3, unsubscribeUrl: "https://kyaa.io/u", logoSrc: "cid:byus-logo",
    });
    expect(fallback.subject).toBe(`(광고) ${REMINDER_MESSAGES.raffle_attendance.en.title}`);
    expect(fallback.text).toContain("locale=en");
  });
});
