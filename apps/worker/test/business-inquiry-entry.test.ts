import { describe, expect, it, vi } from "vitest";

const rpc = vi.hoisted(() => vi.fn());
vi.mock("../src/data-client.js", async (importOriginal) => ({ ...(await importOriginal<typeof import("../src/data-client.js")>()), createWorkerClient: () => ({ rpc }) }));

import { runBusinessInquiryOnce } from "../src/business-inquiry-worker.js";
import { parseNotificationEnv } from "../src/notification-env.js";

const job = { id: "11111111-1111-4111-8111-111111111111", attempt_token: "22222222-2222-4222-8222-222222222222", locale: "ko", contact_name: "문의자", company: "Company", email: "sender@example.com", message: "문의합니다.", inquiry_type: "fanmeeting" };
const base = {
  NOTIFICATION_WORKER_ENABLED: "true", NOTIFICATION_WORKER_ID: "notify-prod-1", NOTIFICATION_WORKER_BATCH_SIZE: "2", NOTIFICATION_WORKER_LEASE_SECONDS: "120",
  SUPABASE_URL: "https://project.supabase.co", SUPABASE_SERVICE_ROLE_KEY: "s".repeat(48),
  WEB_PUSH_VAPID_SUBJECT: "mailto:ops@byus.example", WEB_PUSH_VAPID_PUBLIC_KEY: "A".repeat(88), WEB_PUSH_VAPID_PRIVATE_KEY: "B".repeat(43),
  BUSINESS_INQUIRY_MODE: "ses_email", NOTIFICATION_EXTERNAL_ENVIRONMENT: "prod", SES_REGION: "ap-northeast-2",
};

function queueReturning() {
  rpc.mockReset();
  rpc.mockImplementation(async (name: string) => {
    if (name === "claim_business_inquiry") return { data: [job], error: null };
    return { data: name === "maintain_business_inquiries" ? null : true, error: null };
  });
}

describe("business inquiry entry point sender", () => {
  it.each(["notifications@kyaa.io", "notifications@byus.kr"])("sends from the configured SES_FROM_EMAIL %s, not the constructor default", async SES_FROM_EMAIL => {
    queueReturning();
    const send = vi.fn().mockResolvedValue({ MessageId: "entry-id" });
    expect(await runBusinessInquiryOnce(parseNotificationEnv({ ...base, SES_FROM_EMAIL }), { send })).toBe(1);
    expect(send.mock.calls[0]![0].input.FromEmailAddress).toBe(SES_FROM_EMAIL);
  });

  it("refuses to start without a configured sender instead of falling back to the default", () => {
    expect(() => parseNotificationEnv({ ...base, SES_FROM_EMAIL: undefined })).toThrow();
  });
});
