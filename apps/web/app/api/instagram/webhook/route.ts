import { after } from "next/server";
import { createWebhookHandler, createWebhookVerificationHandler } from "../../../../server/instagram/comment-dm-routes";
import { createInstagramDependencies } from "../../../../server/instagram/dependencies";
import { privateHeaders } from "../../../../server/instagram/pages";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
export const maxDuration = 300;

export function GET(request: Request) {
  return createWebhookVerificationHandler(process.env.INSTAGRAM_WEBHOOK_VERIFY_TOKEN)(request);
}

export async function POST(request: Request) {
  try {
    // Receiving does not depend on the media collection switch (INSTAGRAM_INTEGRATION_ENABLED).
    const { config, commentDm } = createInstagramDependencies({ allowDisabled: true });
    // Instagram Login apps may sign with either the Instagram app secret or the Meta app secret.
    const secrets = [config.appSecret, process.env.INSTAGRAM_WEBHOOK_APP_SECRET].filter((secret): secret is string => Boolean(secret));
    return await createWebhookHandler({ secrets, service: commentDm, later: after })(request);
  } catch {
    return Response.json({ error: { code: "INSTAGRAM_UNAVAILABLE" } }, { status: 503, headers: privateHeaders });
  }
}
