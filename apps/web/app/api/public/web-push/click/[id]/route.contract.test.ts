import { expect, it, vi } from "vitest";

const click = vi.hoisted(() => vi.fn(async () => new Response(null, { status: 302, headers: { location: "/s/raffle" } })));
vi.mock("../../../../../../server/notification/web-push-click", () => ({ createWebPushClickHandlerFromEnvironment: () => click }));
import { GET } from "./route";

it("passes the id from the address to the click handler, which answers with a redirect", async () => {
  const request = new Request("https://dev.kyaa.io/api/public/web-push/click/33333333-3333-4333-8333-333333333333");
  const response = await GET(request, { params: Promise.resolve({ id: "33333333-3333-4333-8333-333333333333" }) });
  expect(click).toHaveBeenCalledWith(request, "33333333-3333-4333-8333-333333333333");
  expect(response.status).toBe(302);
  expect(response.headers.get("location")).toBe("/s/raffle");
});
