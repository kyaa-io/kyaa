import { AuthError } from "../../features/auth/domain/auth-errors";
import { screenLintSummarySchema, type LatestScreenLint } from "../../features/design-system/domain/screen-lint-summary";
import type { AdminSession } from "./admin-session-gate";
import { correlation, json } from "../certification/certification-http";

// The repository is public, so the Actions run list and check runs are readable without a token (60 requests/hour per IP).
// One answer is kept for 15 minutes, which keeps this route at 8 GitHub requests an hour per server.
const API = "https://api.github.com/repos/kyaa-io/kyaa";
const WORKFLOW = "design-screen-lint.yml";
const CHECK_NAME = "Design screen lint (DEV)";
const CACHE_MS = 15 * 60_000;

type Fetcher = (url: string, init: RequestInit) => Promise<Response>;
export interface DesignScreenLintDependencies {
  authorize(input: { authorization: string; correlationId: string }): Promise<AdminSession>;
  fetcher?: Fetcher;
  now?: () => number;
}

const github = async (fetcher: Fetcher, path: string) => {
  const response = await fetcher(`${API}${path}`, { headers: { accept: "application/vnd.github+json", "user-agent": "kyaa-admin-design" }, cache: "no-store" });
  // 404: the workflow is not on main yet, or the commit has no such check. Both mean "no run yet".
  if (response.status === 404) return {};
  if (!response.ok) throw new Error(`GitHub ${response.status}`);
  return response.json() as Promise<Record<string, unknown>>;
};

/** Latest finished workflow run that published a readable summary, or null when none has run yet. */
export async function readLatestScreenLint(fetcher: Fetcher): Promise<LatestScreenLint> {
  const runs = await github(fetcher, `/actions/workflows/${WORKFLOW}/runs?status=completed&per_page=5`);
  for (const run of (runs.workflow_runs as { head_sha?: string; html_url?: string }[] | undefined) ?? []) {
    if (!run.head_sha || !run.html_url) continue;
    const checks = await github(fetcher, `/commits/${run.head_sha}/check-runs?check_name=${encodeURIComponent(CHECK_NAME)}&per_page=1`);
    const text = (checks.check_runs as { output?: { text?: string | null } }[] | undefined)?.[0]?.output?.text;
    if (!text) continue;
    const summary = screenLintSummarySchema.safeParse(JSON.parse(text));
    if (summary.success) return { run: { url: run.html_url, sha: run.head_sha, summary: summary.data } };
  }
  return { run: null };
}

export function createGetDesignScreenLintHandler(dependencies: DesignScreenLintDependencies) {
  const fetcher = dependencies.fetcher ?? fetch;
  const now = dependencies.now ?? Date.now;
  let cached: { at: number; body: LatestScreenLint } | null = null;
  return async function GET(request: Request): Promise<Response> {
    const correlationId = correlation(request);
    try {
      await dependencies.authorize({ authorization: request.headers.get("authorization") ?? "", correlationId });
      if (!cached || now() - cached.at > CACHE_MS) cached = { at: now(), body: await readLatestScreenLint(fetcher) };
      return json(cached.body, 200);
    } catch (error) {
      if (error instanceof AuthError) return json({ error: { code: error.status === 401 ? "UNAUTHENTICATED" : "FORBIDDEN" } }, error.status);
      return json({ error: { code: "DESIGN_SCREEN_LINT_UNAVAILABLE" } }, 503);
    }
  };
}
