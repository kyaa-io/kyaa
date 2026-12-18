import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { AuthError } from "../../features/auth/domain/auth-errors";
import { createVolunteerAdminHandler } from "./volunteer-admin-route";

const id = "10000000-0000-4000-8000-000000000001";
const actor = { appUserId: id, allowlistId: id, email: "admin@example.com", role: "viewer" as const };
const applicant = { id, round: 2, name: "시험 이름", affiliation: "시험 소속", phone: "+821000000001", email: "test@example.com", sponsorIntent: false, sponsorAmount: null, createdAt: "2026-12-16T11:00:00.123456+00:00" };
const deps = { authorizeAdmin: vi.fn(), rpc: vi.fn() };
const handler = createVolunteerAdminHandler(deps);
const request = (url = "https://kyaa.io/api/admin/kyaa-wave-volunteers") => new Request(url, { headers: { authorization: "Bearer token" } });

beforeEach(() => { vi.resetAllMocks(); deps.authorizeAdmin.mockResolvedValue(actor); deps.rpc.mockResolvedValue({ applicants: [applicant] }); });

describe("kyaa wave round 2 admin list", () => {
  it("returns the applicant projection without caching", async () => {
    const response = await handler(request());
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(await response.json()).toEqual({ applicants: [applicant] });
    expect(deps.rpc).toHaveBeenCalledWith("list_admin_wave_volunteer_applications", { p_actor_app_user_id: id, p_actor_admin_allowlist_id: id });
  });
  it("rejects non-admins and unexpected shapes", async () => {
    deps.authorizeAdmin.mockRejectedValueOnce(new AuthError("ADMIN_DISABLED", 403, "denied"));
    expect((await handler(request())).status).toBe(403);
    deps.rpc.mockRejectedValueOnce(new Error("VOLUNTEER_ADMIN_FORBIDDEN"));
    expect((await handler(request())).status).toBe(403);
    deps.rpc.mockResolvedValueOnce({ applicants: [{ ...applicant, ipHash: "x" }] });
    expect((await handler(request())).status).toBe(503);
    expect((await handler(request("https://kyaa.io/api/admin/kyaa-wave-volunteers?all=1"))).status).toBe(400);
  });
});
