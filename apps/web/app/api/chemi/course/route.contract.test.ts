import { beforeEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const { enabled, rewardOn, authorize, rpc } = vi.hoisted(() => ({
  enabled: vi.fn(), rewardOn: vi.fn(), authorize: vi.fn(), rpc: vi.fn(),
}));
vi.mock("@/features/chemi/domain/availability", () => ({ chemiEnabled: enabled, chemiCourseRewardEnabled: rewardOn }));
vi.mock("@/server/fanpage/dependencies", () => ({ createFanpageDependencies: () => ({ authorize, rpc }) }));
import { ANDONG_COURSE } from "@/features/chemi/games/content-course";
import { FPS } from "@/features/chemi/games/engine";
import { runRound } from "@/features/chemi/games/run";
import { play } from "@/features/chemi/games/run-bot";
import { POST } from "./route";

const id = "a57e30ef-79dd-490b-87ba-5fe49e5e9712";
const course = "andong";
function post(body: unknown, signedIn = true) {
  return POST(new Request("https://example.test/api/chemi/course", {
    method: "POST", body: JSON.stringify(body),
    headers: { ...(signedIn ? { authorization: "Bearer fixture" } : {}), "content-type": "application/json" },
  }));
}
beforeEach(() => {
  vi.resetAllMocks();
  enabled.mockReturnValue(true);
  rewardOn.mockReturnValue(true);
  authorize.mockResolvedValue({ appUserId: id });
});

it("stays closed with the chemi tab", async () => {
  enabled.mockReturnValue(false);
  expect((await post({ action: "open", course }, false)).status).toBe(404);
  expect(rpc).not.toHaveBeenCalled();
});

it("hides the reward in the public open answer while the mileage switch is off", async () => {
  rpc.mockResolvedValue({ course, rewardOpen: true, mileage: 100 });
  expect(await (await post({ action: "open", course }, false)).json()).toMatchObject({ rewardOpen: true, reward: true });
  rewardOn.mockReturnValue(false);
  expect(await (await post({ action: "open", course }, false)).json()).toMatchObject({ rewardOpen: false, reward: false });
  expect(authorize).not.toHaveBeenCalled();
});

it("answers the weekly and all-time rankings without a login and with the viewer when signed in", async () => {
  rpc.mockResolvedValue([]);
  expect((await post({ action: "ranking", course, period: "all" }, false)).status).toBe(200);
  expect(rpc).toHaveBeenLastCalledWith("chemi_course_ranking", { p_viewer: null, p_course: course, p_period: "all" });
  await post({ action: "ranking", course, period: "week" });
  expect(rpc).toHaveBeenLastCalledWith("chemi_course_ranking", { p_viewer: id, p_course: course, p_period: "week" });
  expect((await post({ action: "ranking", course, period: "month" }, false)).status).toBe(400);
});

function checkpoint() {
  const sim = runRound(0, ANDONG_COURSE);
  const stop = ANDONG_COURSE.sections[1].endTick;
  const { inputs } = play(0, stop, sim);
  return { sim, prefix: { inputs, ticks: stop, score: sim.state.score, elapsed: 61000 } };
}

it("binds a guest's first two sections to the new play only after replaying them", async () => {
  const { prefix } = checkpoint();
  expect((await post({ action: "start", course, key: id, extra: false, prefix: { ...prefix, score: prefix.score + 1 } })).status).toBe(422);
  expect((await post({ action: "start", course, key: id, extra: false, prefix: { ...prefix, ticks: prefix.ticks - 60 } })).status).toBe(422);
  expect(rpc).not.toHaveBeenCalled();
  rpc.mockResolvedValueOnce({ playId: id }).mockResolvedValueOnce({ playId: id, seed: 1125, issuedAt: new Date().toISOString(), status: "issued", prefix: null });
  expect((await post({ action: "start", course, key: id, extra: false, prefix })).status).toBe(200);
  expect(rpc).toHaveBeenNthCalledWith(1, "chemi_course_issue_play", {
    p_user: id, p_course: course, p_request_key: id, p_extra: false, p_expected_cost: null,
    p_prefix: { inputs: prefix.inputs, ticks: prefix.ticks, score: prefix.score },
  });
});

it("starts a plain run when prefix is left out or null, as a member with nothing to continue sends it", async () => {
  for (const extra of [{}, { prefix: null }]) {
    rpc.mockReset();
    rpc.mockResolvedValueOnce({ playId: id }).mockResolvedValueOnce({ playId: id, seed: 1125, issuedAt: new Date().toISOString(), status: "issued", prefix: null });
    expect((await post({ action: "start", course, key: id, extra: false, ...extra })).status).toBe(200);
    expect(rpc).toHaveBeenNthCalledWith(1, "chemi_course_issue_play", {
      p_user: id, p_course: course, p_request_key: id, p_extra: false, p_expected_cost: null, p_prefix: null,
    });
  }
});

it("stores a finished course with the stars its replay earns", async () => {
  const sim = runRound(0, ANDONG_COURSE);
  const { inputs } = play(0, FPS * 151, sim);
  rpc.mockResolvedValueOnce({ playId: id, issuedAt: new Date(Date.now() - 151000).toISOString(), prefix: null }).mockResolvedValueOnce({ cleared: true });
  expect((await post({ action: "finish", playId: id, inputs, ticks: sim.state.tick, score: sim.state.score })).status).toBe(200);
  const call = rpc.mock.calls[1];
  expect(call[0]).toBe("chemi_course_finish");
  expect(call[1]).toMatchObject({ p_user: id, p_play: id, p_score: sim.state.score, p_cleared: true, p_reward: true });
  expect(call[1].p_stars).toBeGreaterThanOrEqual(1);
  expect(call[1].p_log.inputs).toEqual(inputs);
});

it("joins the stored guest presses with the signed-in presses and rejects edits", async () => {
  const { sim, prefix } = checkpoint();
  const stored = { inputs: prefix.inputs, ticks: prefix.ticks, score: prefix.score };
  const rest = play(0, FPS * 151, sim);
  const body = { action: "finish", playId: id, inputs: rest.inputs, ticks: sim.state.tick, score: sim.state.score };
  const issuedAt = new Date(Date.now() - 100000).toISOString();
  rpc.mockResolvedValueOnce({ playId: id, issuedAt, prefix: stored }).mockResolvedValueOnce({ cleared: true });
  expect((await post(body)).status).toBe(200);
  expect(rpc.mock.calls[1][1].p_log.inputs).toEqual([...prefix.inputs, ...rest.inputs]);
  rpc.mockReset();
  rpc.mockResolvedValueOnce({ playId: id, issuedAt, prefix: stored });
  expect((await post({ ...body, score: body.score + 5 })).status).toBe(422);
  rpc.mockResolvedValueOnce({ playId: id, issuedAt, prefix: stored });
  expect((await post({ ...body, inputs: [[prefix.ticks, 1], ...rest.inputs] })).status).toBe(422);
  expect(rpc).toHaveBeenCalledTimes(2);
});

it("tells a signed-in viewer whether the mileage reward is switched on", async () => {
  rpc.mockResolvedValue({ freeRemaining: 3, open: { rewardOpen: true, mileage: 100 } });
  expect(await (await post({ action: "lobby", course })).json()).toMatchObject({ open: { reward: true, mileage: 100 } });
  expect(rpc).toHaveBeenLastCalledWith("chemi_course_lobby", { p_user: id, p_course: course, p_reward: true });
  rewardOn.mockReturnValue(false);
  expect(await (await post({ action: "lobby", course })).json()).toMatchObject({ open: { reward: false } });
  expect(rpc).toHaveBeenLastCalledWith("chemi_course_lobby", { p_user: id, p_course: course, p_reward: false });
});
