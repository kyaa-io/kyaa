import { z } from "zod";
import { questionContext } from "@/features/chemi/domain/question-context";
import { boundedJson } from "@/server/certification/certification-http";
import { chemiFeatureClosedResponse } from "@/server/chemi/dependencies";
import { chemiAuthenticatedHandler } from "@/server/chemi-profile/handlers";
import { createFanpageDependencies } from "@/server/fanpage/dependencies";

const consent = z.discriminatedUnion("topic", [
  z.strictObject({ topic: z.literal("work"), value: z.enum(questionContext.work), consent: z.literal(true) }),
  z.strictObject({ topic: z.literal("love"), value: z.enum(questionContext.love), consent: z.literal(true) }),
]);
const headers = { "Cache-Control": "private, no-store", Vary: "Authorization" };
const route = (action: "read" | "delete" | "save", request: Request) => {
  const closed = action === "save" ? chemiFeatureClosedResponse("ask") : null;
  if (closed) return closed;
  return chemiAuthenticatedHandler(async (input, deps, user) => {
    const context = action === "save" ? consent.parse(await boundedJson(input, 512)) : null;
    const data = await deps.rpc("chemi_optional_question_context", {
      p_user: user, p_action: action, p_topic: context?.topic ?? null, p_value: context?.value ?? null,
    });
    return Response.json(data, { headers });
  })(createFanpageDependencies())(request);
};

export const GET = (request: Request) => route("read", request);
export const PUT = (request: Request) => route("save", request);
export const DELETE = (request: Request) => route("delete", request);
