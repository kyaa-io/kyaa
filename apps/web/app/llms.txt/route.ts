import { signupRaffleEnabled } from "@/server/config/feature-flags";
import { llmsText } from "@/seo/llms";

export const dynamic = "force-dynamic";

export function GET() {
  return new Response(llmsText(Date.now(), signupRaffleEnabled()), {
    headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" },
  });
}
