import "server-only";
import { z } from "zod";
import { chemiClosedResponse, chemiFeatureClosedResponse } from "@/server/chemi/dependencies";
import { boundedJson } from "@/server/certification/certification-http";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";
import { chemiAuthenticatedHandler } from "@/server/chemi-profile/handlers";

const reminder = z.strictObject({
  kind: z.enum(["tomorrow", "free_ask", "minor_limit"]),
  content: z.enum(["", "saju", "fortune", "star", "tarot"]).default(""),
});

export function reminderRoute(request: Request, enabled: boolean) {
  // 끄기(DELETE)는 운영에서도 받는다. 새 신청만 닫는다.
  const closed = enabled ? chemiFeatureClosedResponse("reminders") : chemiClosedResponse();
  if (closed) return closed;
  return chemiAuthenticatedHandler(async (input, deps, user) => {
    const { kind, content } = reminder.parse(await boundedJson(input, 512));
    const result = await deps.rpc("chemi_reminder_set", {
      p_user: user, p_kind: kind, p_content: content, p_enabled: enabled,
    });
    return Response.json(result, { headers: { "cache-control": "private, no-store", vary: "Authorization" } });
  })(createFanpageDependencies())(request);
}

const status = z.strictObject({ content: z.enum(["saju", "fortune", "star", "tarot"]) });

/** 내일 알림을 이미 신청했는지. 화면이 열릴 때 '내일 알려 드릴게요' 상태로 보이게 한다. */
export function reminderStatusRoute(request: Request) {
  const closed = chemiFeatureClosedResponse("reminders");
  if (closed) return closed;
  return chemiAuthenticatedHandler(async (input, deps, user) => {
    const { content } = status.parse({ content: new URL(input.url).searchParams.get("content") });
    const reminded = await deps.rpc("chemi_reminder_status", { p_user: user, p_kind: "tomorrow", p_content: content });
    return Response.json({ reminded: reminded === true }, { headers: { "cache-control": "private, no-store", vary: "Authorization" } });
  })(createFanpageDependencies())(request);
}
