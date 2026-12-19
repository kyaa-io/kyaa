import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { authorizeAdmin, rpc } = vi.hoisted(() => ({ authorizeAdmin: vi.fn(), rpc: vi.fn() }));
vi.mock("@/server/fanpage/dependencies", () => ({ createFanpageDependencies: () => ({ authorizeAdmin, rpc }) }));
import { GET } from "./route";

const id = "10000000-0000-4000-8000-000000000001";
beforeEach(() => { vi.resetAllMocks(); authorizeAdmin.mockResolvedValue({ appUserId: id, allowlistId: id, role: "viewer" }); });

// The JSON shape list_admin_wave_volunteer_applications builds (timestamps as Postgres prints them).
it("passes the SQL projection through the admin schema", async () => {
  rpc.mockResolvedValue({ applicants: [{ id, round: 2, name: "Test Name", affiliation: "Test Org", phone: "+821012345678", email: "test@example.com", sponsorIntent: true, sponsorAmount: 50000, createdAt: "2026-12-16T20:30:00.123456+09:00" }] });
  const response = await GET(new Request("https://kyaa.io/api/admin/kyaa-wave-volunteers", { headers: { authorization: "Bearer fixture" } }));
  expect(response.status).toBe(200);
  expect((await response.json()).applicants).toHaveLength(1);
});

it("returns an empty list", async () => {
  rpc.mockResolvedValue({ applicants: [] });
  expect(await (await GET(new Request("https://kyaa.io/api/admin/kyaa-wave-volunteers", { headers: { authorization: "Bearer fixture" } }))).json()).toEqual({ applicants: [] });
});
