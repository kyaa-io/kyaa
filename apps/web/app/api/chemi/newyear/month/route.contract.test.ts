import { expect, it, vi } from "vitest";
import { POST } from "./route";
import { rewardRoute } from "@/server/chemi-reading/routes";
vi.mock("@/server/chemi-reading/routes", () => ({rewardRoute: vi.fn()}));
it("passes the authenticated request to the monthly reading handler", async () => {
  const request = new Request("https://example.test/api/chemi/newyear/month", {method:"POST"});
  await POST(request);
  expect(rewardRoute).toHaveBeenCalledWith("newyearMonth", request);
});
