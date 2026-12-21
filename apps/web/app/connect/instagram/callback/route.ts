import { createCommentDmCallbackHandler, isCommentDmState } from "../../../../server/instagram/comment-dm-routes";
import { createInstagramDependencies } from "../../../../server/instagram/dependencies";
import { createInstagramCallbackHandler } from "../../../../server/instagram/routes";
import { createInstagramOwnerCallbackHandler, isOwnerInstagramState } from "../../../../server/instagram/owner-routes";
import { instagramRequestLocale, unavailablePage } from "../../../../server/instagram/pages";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
async function handle(request: Request) {
  try {
    const state = new URL(request.url).searchParams.get("state");
    // Connecting a DM account does not depend on the media collection switch.
    if (isCommentDmState(state)) return await createCommentDmCallbackHandler(createInstagramDependencies({ allowDisabled: true }))(request);
    const dependencies = createInstagramDependencies();
    return await (isOwnerInstagramState(state)
      ? createInstagramOwnerCallbackHandler(dependencies)
      : createInstagramCallbackHandler(dependencies))(request);
  }
  catch { return unavailablePage(instagramRequestLocale(request)); }
}
export const GET = handle;
