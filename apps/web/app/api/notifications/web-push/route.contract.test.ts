import { expect, it, vi } from "vitest";

const handler = vi.hoisted(() => vi.fn(async () => Response.json({ prompt: true })));
vi.mock("../../../../server/notification/notification-route-dependencies", () => ({ createNotificationRouteDependencies: () => ({ marker: "deps" }) }));
vi.mock("../../../../server/notification/notification-route", () => ({ createGetWebPushPromptHandler: (deps: unknown) => { expect(deps).toEqual({ marker: "deps" }); return handler; } }));
import { GET } from "./route";

it("hands the signed-in request to the prompt handler and returns its answer", async () => {
  const request = new Request("https://dev.kyaa.io/api/notifications/web-push", { headers: { authorization: "Bearer t" } });
  const response = await GET(request);
  expect(handler).toHaveBeenCalledWith(request);
  expect(await response.json()).toEqual({ prompt: true });
});
