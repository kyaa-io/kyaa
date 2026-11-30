import { z } from "zod";
import { AuthError } from "@/features/auth/domain/auth-errors";
import { chemiCourseRewardEnabled, chemiEnabled } from "@/features/chemi/domain/availability";
import { ANDONG_COURSE, cardCount, courseStars } from "@/features/chemi/games/content-course";
import { verifyContinuedCourse, verifyGuestCheckpoint } from "@/features/chemi/games/content-course-replay";
import { FPS } from "@/features/chemi/games/engine";
import { verifyRun } from "@/features/chemi/games/run";
import { boundedJson } from "@/server/certification/certification-http";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";

const course = z.literal(ANDONG_COURSE.id);
const inputs = z.array(z.tuple([z.int(), z.int()])).max(6000);
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("open"), course }),
  z.object({ action: z.literal("ranking"), course, period: z.enum(["week", "all"]) }),
  z.object({ action: z.literal("lobby"), course }),
  z.object({ action: z.literal("stamps") }),
  z.object({
    action: z.literal("start"), course, key: z.uuid(), extra: z.boolean(), expectedCost: z.int().optional(),
    // 로그인 전에 달린 앞 두 구간. 서버가 다시 재생해 맞는지 본 뒤 판에 붙인다.
    prefix: z.object({ inputs, ticks: z.int(), score: z.int(), elapsed: z.int() }).optional(),
  }),
  z.object({ action: z.literal("cancel"), key: z.uuid() }),
  z.object({ action: z.literal("leave"), playId: z.uuid() }),
  z.object({ action: z.literal("finish"), playId: z.uuid(), inputs, ticks: z.int(), score: z.int() }),
]);

function reply(data: unknown, status = 200) {
  return Response.json(data, { status, headers: { "cache-control": "private, no-store" } });
}

type Info = { playId: string; seed: number; issuedAt: string; status: string; prefix: { inputs: [number, number][]; ticks: number; score: number } | null };

export async function POST(request: Request) {
  if (!chemiEnabled()) return reply({}, 404);
  try {
    const parsed = command.safeParse(await boundedJson(request, 131072).catch(() => null));
    if (!parsed.success) return reply({}, 400);
    const body = parsed.data;
    const { authorize, rpc } = createFanpageDependencies(request);
    const reward = chemiCourseRewardEnabled();
    if (body.action === "open") {
      const open = await rpc("chemi_course_open", { p_course: body.course }) as { rewardOpen: boolean } | null;
      return open ? reply({ ...open, rewardOpen: reward && open.rewardOpen, reward }) : reply({}, 404);
    }
    if (body.action === "ranking") {
      const authorization = request.headers.get("authorization");
      const viewer = authorization ? (await authorize(authorization)).appUserId : null;
      return reply({ ranking: await rpc("chemi_course_ranking", { p_viewer: viewer, p_course: body.course, p_period: body.period }) });
    }
    const { appUserId: p_user } = await authorize(request.headers.get("authorization"));
    switch (body.action) {
      case "lobby": {
        const lobby = await rpc("chemi_course_lobby", { p_user, p_course: body.course, p_reward: reward }) as { open: object };
        return reply({ ...lobby, open: { ...lobby.open, reward } });
      }
      case "stamps":
        return reply({ stamps: await rpc("chemi_course_stamp_list", { p_user }) });
      case "cancel":
        return reply(await rpc("chemi_cancel_play", { p_user, p_game: "course", p_request_key: body.key }));
      case "leave":
        return reply(await rpc("chemi_course_leave", { p_user, p_play: body.playId }));
      case "start": {
        if (body.prefix) {
          try { verifyGuestCheckpoint(body.prefix, body.prefix.elapsed); } catch { return reply({ error: "INVALID_REPLAY" }, 422); }
        }
        const prefix = body.prefix && { inputs: body.prefix.inputs, ticks: body.prefix.ticks, score: body.prefix.score };
        const ticket = await rpc("chemi_course_issue_play", {
          p_user, p_course: body.course, p_request_key: body.key, p_extra: body.extra,
          p_expected_cost: body.expectedCost ?? null, p_prefix: prefix ?? null,
        }) as { playId: string };
        const issued = await rpc("chemi_course_info", { p_user, p_play: ticket.playId }) as Info | null;
        return issued?.status === "issued" ? reply(issued) : reply({ error: "CHEMI_INVALID" }, 409);
      }
      case "finish": {
        const info = await rpc("chemi_course_info", { p_user, p_play: body.playId }) as Info | null;
        if (!info) return reply({}, 404);
        const elapsed = Date.now() - Date.parse(info.issuedAt);
        let state;
        try {
          state = info.prefix
            ? verifyContinuedCourse(info.prefix, { inputs: body.inputs, ticks: body.ticks, score: body.score }, elapsed + info.prefix.ticks * 1000 / FPS)
            : verifyRun(ANDONG_COURSE.seed, body.ticks, body.inputs, body.score, elapsed, ANDONG_COURSE);
        } catch {
          return reply({ error: "INVALID_REPLAY" }, 422);
        }
        const log = { ticks: state.tick, inputs: info.prefix ? [...info.prefix.inputs, ...body.inputs] : body.inputs };
        return reply(await rpc("chemi_course_finish", {
          p_user, p_play: body.playId, p_score: state.score, p_log: log,
          p_cleared: state.cleared, p_stars: courseStars(state), p_cards: cardCount(state.cards), p_reward: reward,
        }));
      }
    }
  } catch (e) {
    if (e instanceof AuthError) return reply({ error: e.code }, e.status);
    const message = e instanceof Error ? e.message : "";
    if (message.includes("GROUP_WALLET_INSUFFICIENT_BALANCE")) return reply({ error: "INSUFFICIENT_POINTS" }, 409);
    if (message.includes("CHEMI_ACCOUNT_CLOSED")) return reply({ error: "CHEMI_ACCOUNT_CLOSED" }, 403);
    if (message.includes("CHEMI_LIMIT")) return reply({ error: "CHEMI_LIMIT" }, 409);
    if (message.includes("CHEMI_INVALID") || message.includes("CHEMI_REQUEST_KEY_REUSED")) return reply({ error: "CHEMI_INVALID" }, 409);
    return reply({ error: "CHEMI_UNAVAILABLE" }, 503);
  }
}
