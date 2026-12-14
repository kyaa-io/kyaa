import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const loadServerEnv = vi.fn();
vi.mock("@/server/config/env", () => ({ loadServerEnv: () => loadServerEnv() }));
const handlerFactory = vi.fn();
vi.mock("@/server/telegram/deployment-notice", () => ({ createDeploymentNoticeHandler: (options: unknown) => handlerFactory(options) }));

import { POST } from "./route";

const request = () => new Request("https://dev.kyaa.io/api/internal/telegram/deployment-notices", { method: "POST" });

describe("deployment notice route", () => {
  afterEach(() => { vi.restoreAllMocks(); loadServerEnv.mockReset(); handlerFactory.mockReset(); });

  it("hands the optional GitHub read token to the handler", async () => {
    loadServerEnv.mockReturnValue({ TELEGRAM_BUG_REPORT_OPERATOR_SECRET: "op", TELEGRAM_BUG_REPORT_BOT_TOKEN: "bot", GITHUB_NOTICE_READ_TOKEN: "gh" });
    handlerFactory.mockReturnValue(async () => Response.json({ ok: true }));
    expect((await POST(request())).status).toBe(200);
    expect(handlerFactory).toHaveBeenCalledWith({ secret: "op", botToken: "bot", githubToken: "gh" });
  });

  it("names the env stage and the invalid variable names, never the message, when configuration fails", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    loadServerEnv.mockImplementation(() => { throw Object.assign(new Error("Invalid environment variables: SECRET_VALUE=hunter2"), { name: "EnvironmentValidationError", invalidKeys: ["DATABASE_URL"] }); });
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: "TELEGRAM_OPERATOR_UNAVAILABLE", step: "env", errorName: "EnvironmentValidationError" } });
    expect(warn).toHaveBeenCalledWith("TELEGRAM_OPERATOR_UNAVAILABLE", { step: "env", errorName: "EnvironmentValidationError", invalidKeys: ["DATABASE_URL"] });
    expect(JSON.stringify(warn.mock.calls)).not.toContain("hunter2");
  });

  it("names the handler stage when the handler itself throws", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    loadServerEnv.mockReturnValue({});
    handlerFactory.mockReturnValue(async () => { throw new TypeError("boom"); });
    const response = await POST(request());
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: { code: "TELEGRAM_OPERATOR_UNAVAILABLE", step: "handler", errorName: "TypeError" } });
  });
});
