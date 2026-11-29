import { SendEmailCommand, SESv2Client } from "@aws-sdk/client-sesv2";
import { z } from "zod";
import { sesFeedbackFields, type SesFeedbackConfig, type SesV2SendClient } from "./adapters/ses-email-sender.js";
import { createWorkerClient } from "./data-client.js";
import { emailInlineAssets } from "./email-inline-assets.js";
import { deriveEmailUnsubscribeKey, emailUnsubscribeHeaders, emailUnsubscribeLinks, signEmailUnsubscribeToken } from "./email-unsubscribe.js";
import { reminderLocale, renderEventReminderMail } from "./event-reminder-mail-template.js";
import type { NotificationWorkerEnv } from "./notification-env.js";

// What claim_event_reminder_mail returns (supabase/migrations/20270116160300_event_reminder_mail.sql).
export const claimedReminderSchema = z.object({
  id: z.uuid(),
  token: z.uuid(),
  campaign: z.string().regex(/^[a-z0-9-]{1,60}$/),
  kind: z.literal("raffle_attendance"),
  destination: z.email(),
  locale: z.string(),
  closesAt: z.iso.datetime({ offset: true }),
  daysLeft: z.number().int().nonnegative(),
});
export const stoppedReminderSchema = z.object({ stopped: z.string(), reason: z.string() });

/** One worker tick sends at most this many; the sending hour has sixty ticks. */
const PER_TICK = 20;

export interface ReminderMailConfig {
  client: SesV2SendClient;
  fromEmail: string;
  origin: string;
  unsubscribeSecret: string | undefined;
  feedback: SesFeedbackConfig;
}

export async function drainEventReminderMail(
  rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>,
  config: ReminderMailConfig,
  remainingTimeInMillis?: () => number,
): Promise<number> {
  // Advertising mail never goes out without its unsubscribe link, so fail before claiming anyone.
  const key = deriveEmailUnsubscribeKey(config.unsubscribeSecret);
  const { attachments } = await emailInlineAssets(undefined, { origin: config.origin });
  const logo = attachments.filter((attachment) => attachment.ContentId === "byus-logo");

  let sent = 0;
  while (sent < PER_TICK && (remainingTimeInMillis?.() ?? Infinity) > 35_000) {
    const row = await rpc("claim_event_reminder_mail", {});
    if (row === null) break;
    const stopped = stoppedReminderSchema.safeParse(row);
    if (stopped.success) {
      console.error(JSON.stringify({ event: "event_reminder_stopped", campaign: stopped.data.stopped, reason: stopped.data.reason }));
      // Reported once as a failed queue so it shows up with the worker's other failures.
      throw new Error("EVENT_REMINDER_STOPPED");
    }
    const job = claimedReminderSchema.parse(row);
    let providerMessageId: string | null = null;
    try {
      const links = emailUnsubscribeLinks(
        config.origin,
        signEmailUnsubscribeToken(key, { notificationId: job.id, templateKey: "event_reminder", destination: job.destination }),
        reminderLocale(job.locale) === "ko" ? "ko" : "en",
      );
      const mail = renderEventReminderMail({
        kind: job.kind, locale: job.locale, campaign: job.campaign, origin: config.origin,
        closesAt: job.closesAt, daysLeft: job.daysLeft, unsubscribeUrl: links.pageUrl, logoSrc: "cid:byus-logo",
      });
      const response = await config.client.send(new SendEmailCommand({
        FromEmailAddress: config.fromEmail,
        Destination: { ToAddresses: [job.destination] },
        ReplyToAddresses: ["support@kyaa.io"],
        ...sesFeedbackFields(config.feedback),
        Content: { Simple: {
          Headers: emailUnsubscribeHeaders(links),
          Attachments: logo,
          Subject: { Data: mail.subject, Charset: "UTF-8" },
          Body: { Html: { Data: mail.html, Charset: "UTF-8" }, Text: { Data: mail.text, Charset: "UTF-8" } },
        } },
      }));
      providerMessageId = response.MessageId ?? null;
    } catch (error) {
      // The error name only: SES messages can repeat the address.
      console.error(JSON.stringify({ event: "event_reminder_send_failed", campaign: job.campaign, name: error instanceof Error ? error.name : "unknown" }));
    }
    if (await rpc("finish_event_reminder_mail", { p_id: job.id, p_token: job.token, p_provider_message_id: providerMessageId }) !== true) {
      throw new Error("EVENT_REMINDER_STALE_ATTEMPT");
    }
    // A refused send usually means the next one is refused too; the next tick tries another member.
    if (providerMessageId === null) break;
    sent++;
  }
  return sent;
}

/**
 * Sends only through the account that reports delivery, bounce and complaint events (feedback set): the campaign's
 * stop rules are blind without them. Which campaigns send at all is decided in the database (state off by default).
 */
export async function runEventReminderMailOnce(
  env: NotificationWorkerEnv,
  client: SesV2SendClient | undefined,
  feedback: SesFeedbackConfig | undefined,
  remainingTimeInMillis?: () => number,
): Promise<number> {
  // No unsubscribe signing secret means no advertising mail (see drainEventReminderMail).
  if (!feedback || !env.POSTGREST_SERVICE_TOKEN) return 0;
  const db = createWorkerClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, env, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(10_000) }) },
  });
  return drainEventReminderMail(async (name, args) => {
    const { data, error } = await db.rpc(name, args);
    if (error) throw new Error("EVENT_REMINDER_QUEUE_UNAVAILABLE");
    return data;
  }, {
    client: client ?? new SESv2Client({
      region: env.SES_REGION!,
      maxAttempts: 1,
      requestHandler: { connectionTimeout: 2_000, requestTimeout: 8_000, throwOnRequestTimeout: true },
    }),
    fromEmail: env.SES_FROM_EMAIL!,
    origin: env.NOTIFICATION_EXTERNAL_ENVIRONMENT === "prod" ? "https://kyaa.io" : "https://dev.kyaa.io",
    unsubscribeSecret: env.POSTGREST_SERVICE_TOKEN,
    feedback,
  }, remainingTimeInMillis);
}
