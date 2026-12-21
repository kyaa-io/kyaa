import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { env, afterTasks, createNotifier, notify } = vi.hoisted(() => ({
  env: { current: {} as Record<string, string | undefined> },
  afterTasks: [] as Array<() => Promise<void>>,
  createNotifier: vi.fn(),
  notify: vi.fn(),
}));
vi.mock("next/server", () => ({ after: (task: () => Promise<void>) => { afterTasks.push(task); } }));
vi.mock("@/server/cron/owner", () => ({ cronOwnerResponse: () => null }));
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => env.current }));
vi.mock("@/server/data/client", () => ({ createClient: () => ({ rpc: vi.fn() }) }));
vi.mock("@/server/seo/indexnow", () => ({ createIndexNowHandler: () => async () => new Response(null, { status: 204 }), runIndexNow: vi.fn() }));
vi.mock("@/server/seo/indexnow-store", () => ({ createIndexNowStoreFromEnvironment: vi.fn() }));
vi.mock("@/server/seo/publication-snapshot", () => ({ loadSearchPublicationSnapshot: vi.fn() }));
vi.mock("@/server/wave-volunteer/like-digest", () => ({ createWaveLikeDigestNotifier: createNotifier }));
import { GET } from "./route";

// Sample values only.
const base = { SUPABASE_URL: "http://db.test", SUPABASE_SERVICE_ROLE_KEY: "service-role-test-key-0000", NEXT_PUBLIC_APP_URL: "https://kyaa.io" };
const ALERT_ROOM = "-1003600000001";
const BUG_REPORT_BOT = "8135965800:bugreportbugreportbugreportbugrepor";
const ALERT_BOT = "8135965801:alertbotalertbotalertbotalertbotale";

async function tick() {
  afterTasks.length = 0;
  await GET(new Request("https://kyaa.io/api/internal/seo/indexnow"));
  for (const task of afterTasks) await task();
}

beforeEach(() => {
  vi.resetAllMocks();
  notify.mockResolvedValue("none");
  createNotifier.mockReturnValue(notify);
});

it("sends the like summary with the KYAA-ALERT bot to the KYAA-ALERT room", async () => {
  env.current = { ...base, TELEGRAM_BUG_REPORT_BOT_TOKEN: BUG_REPORT_BOT, TELEGRAM_KYAA_ALERT_BOT_TOKEN: ALERT_BOT, TELEGRAM_KYAA_ALERT_CHAT_ID: ALERT_ROOM };
  await tick();
  expect(createNotifier).toHaveBeenCalledWith(expect.objectContaining({ botToken: ALERT_BOT, chatId: ALERT_ROOM }));
  expect(notify).toHaveBeenCalledTimes(1);
});

it("stays off without the KYAA-ALERT bot and never falls back to the bug-report bot", async () => {
  env.current = { ...base, TELEGRAM_BUG_REPORT_BOT_TOKEN: BUG_REPORT_BOT, TELEGRAM_KYAA_ALERT_CHAT_ID: ALERT_ROOM };
  await tick();
  expect(createNotifier).not.toHaveBeenCalled();
});

it("stays off without the KYAA-ALERT room", async () => {
  env.current = { ...base, TELEGRAM_KYAA_ALERT_BOT_TOKEN: ALERT_BOT };
  await tick();
  expect(createNotifier).not.toHaveBeenCalled();
});
