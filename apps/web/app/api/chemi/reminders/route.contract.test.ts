import { expect, it, vi } from "vitest";
import { DELETE, GET, POST } from "./route";

const { reminderRoute, reminderStatusRoute } = vi.hoisted(() => ({ reminderRoute: vi.fn(), reminderStatusRoute: vi.fn() }));
vi.mock("@/server/chemi-mail/reminders", () => ({ reminderRoute, reminderStatusRoute }));

it("routes POST to subscribe and DELETE to cancel", () => {
  const request = new Request("https://example.test/api/chemi/reminders");
  POST(request);
  DELETE(request);
  expect(reminderRoute.mock.calls).toEqual([[request, true], [request, false]]);
});

it("routes GET to the subscription status", () => {
  const request = new Request("https://example.test/api/chemi/reminders?content=star");
  GET(request);
  expect(reminderStatusRoute).toHaveBeenCalledWith(request);
});
