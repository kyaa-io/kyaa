import "server-only";

import { z } from "zod";
import { telegramNoticeFetch } from "./telegram-notice-fetch";
import { boundedJson, operatorAuthorized } from "./bug-report-routes";
import { SALLY_BUG_REPORT_CHAT_ID } from "./bug-report-repository";

const HEADERS = { "cache-control": "private, no-store", vary: "Authorization" };
const REPOSITORY_ID = 1307387500;
const REPOSITORY = "kyaa-io/kyaa";
// Album photos Telegram may fail to download before the notice gives up (one POST per dropped photo, plus the first).
const MAX_DROPPED_PHOTOS = 3;
// All Telegram sends of one notice share this budget: the CloudFront origin in front of the server reads for 30 seconds by default
// (OriginReadTimeout is not set in infrastructure/aws/platform/environment.json), and a cut request leaves the result unknown.
const TELEGRAM_BUDGET_MS = 25_000;
// A retry that would get less than this cannot finish a send, so it is not started.
const MIN_RETRY_MS = 3_000;
const PRODUCTION_ENVIRONMENTS = ["Production", "Production – kyaa", "Production – kyaawave"];
const requestSchema = z.object({
  site: z.enum(["kyaa", "wave", "dev"]).default("kyaa"),
  deploymentId: z.number().int().positive().safe(),
  receiptId: z.number().int().positive().safe(),
  images: z.array(z.string().regex(/^release-notes\/images\/[a-z0-9-]+\.png$/)).min(1).max(10).optional(),
  text: z.string().min(20).max(3900).refine(text => {
    if (!/^(?:✅ (?:kyaa|ByUs|kyaa wave)|\[DEV 반영\] kyaa) 수정사항이 반영됐어요\n/.test(text) || !/[가-힣]/.test(text) || /[\x00-\x09\x0b-\x1f\x7f]/.test(text)) return false;
    const links = text.match(/https?:\/\/\S+/g) ?? [];
    return links.length > 0 && links.every(link => /^https:\/\/(?:kyaa\.io|byus\.kr|kyaawave\.com|dev\.kyaa\.io)\/[a-zA-Z0-9/_-]*$/.test(link));
  }),
}).strict().refine(input => !input.images?.length || input.text.length <= 1024 * input.images.length)
  .refine(input => {
    const wave = input.site === "wave";
    if (input.site === "dev") return input.text.startsWith("[DEV 반영] kyaa ") && (input.text.match(/https?:\/\/\S+/g) ?? []).every(link => link.startsWith("https://dev.kyaa.io/"));
    if (input.text.startsWith("[DEV 반영]") || input.text.includes("https://dev.kyaa.io/")) return false;
    return input.text.startsWith("✅ kyaa wave ") === wave &&
      (input.text.match(/https?:\/\/\S+/g) ?? []).every(link => link.startsWith("https://kyaawave.com/") === wave);
  });

type VerificationStep = "repository" | "canonicalRepository" | "deployment" | "statuses" | "receipt" | "run" | "compare" | "health";
type VerificationKind = "http" | "timeout" | "network" | "json" | "untrusted";

// Which read-only lookup failed and how, without any response body, URL or token.
class VerificationFailure extends Error {
  constructor(readonly step: VerificationStep, readonly kind: VerificationKind, readonly status?: number, readonly rateLimited = false, readonly retried = false, readonly retryAfterSeconds?: number) {
    super(`${step}:${kind}`);
  }
}

// How long GitHub asks the caller to stay away, from Retry-After (seconds) or else the x-ratelimit-reset time (epoch seconds).
// Capped at an hour so a bad header cannot ask the sender to wait for ever; absent when GitHub gave no usable hint.
const MAX_RETRY_AFTER_SECONDS = 3600;
function retryAfterSeconds(headers: Headers, nowMs: number) {
  const retryAfter = headers.get("retry-after");
  const reset = headers.get("x-ratelimit-reset");
  const seconds = retryAfter !== null && /^\d{1,6}$/.test(retryAfter.trim()) ? Number(retryAfter)
    : reset !== null && /^\d{1,12}$/.test(reset.trim()) ? Math.ceil(Number(reset) - nowMs / 1000)
    : undefined;
  return seconds === undefined ? undefined : Math.min(Math.max(seconds, 0), MAX_RETRY_AFTER_SECONDS);
}

// 403/429 with no quota left, or with a Retry-After (GitHub's secondary limit), is a rate limit. Any other 403 is a permission problem.
const httpFailure = (step: VerificationStep, response: Response, retried = false) => {
  const limited = [403, 429].includes(response.status) && (response.headers.get("x-ratelimit-remaining") === "0" || response.headers.get("retry-after") !== null);
  return new VerificationFailure(step, "http", response.status, limited, retried, limited ? retryAfterSeconds(response.headers, Date.now()) : undefined);
};

// A receipt or deployment created moments ago can read 404 for a second. Only these lookups get one more try, and only on a 404.
const NOT_FOUND_RETRY_STEPS: readonly VerificationStep[] = ["deployment", "statuses", "receipt"];
const NOT_FOUND_RETRY_DELAY_MS = 1500;

const isTimeout = (error: unknown) => (error as { name?: unknown } | null)?.name === "TimeoutError";

export function describeVerificationFailure(error: unknown) {
  if (error instanceof VerificationFailure) {
    return { step: error.step, kind: error.kind, ...(error.status === undefined ? {} : { status: error.status }), rateLimited: error.rateLimited, ...(error.retried ? { retried: true } : {}), ...(error.retryAfterSeconds === undefined ? {} : { retryAfterSeconds: error.retryAfterSeconds }) };
  }
  const name = typeof (error as { name?: unknown } | null)?.name === "string" ? String((error as { name: string }).name).slice(0, 40) : "unknown";
  return { step: "unexpected", kind: "unexpected", errorName: name, rateLimited: false };
}

function albumCaptions(text: string, imageCount: number) {
  const captions: string[] = [];
  for (const line of text.split("\n")) {
    if (Array.from(line).length > 1024) throw new Error("CAPTION_LINE_TOO_LONG");
    const previous = captions.at(-1);
    const joined = previous === undefined ? line : `${previous}\n${line}`;
    if (previous !== undefined && Array.from(joined).length <= 1024) captions[captions.length - 1] = joined;
    else captions.push(line);
  }
  if (captions.length > imageCount) throw new Error("TOO_MANY_CAPTIONS");
  return captions;
}

export function createDeploymentNoticeHandler({ secret, botToken, githubToken, fetcher = telegramNoticeFetch, notFoundRetryDelayMs = NOT_FOUND_RETRY_DELAY_MS }: {
  secret?: string; botToken?: string; githubToken?: string; fetcher?: typeof fetch; notFoundRetryDelayMs?: number;
}) {
  // The token goes only to api.github.com; the health and Telegram calls never carry it.
  const githubHeaders: Record<string, string> = { accept: "application/vnd.github+json", ...(githubToken ? { authorization: `Bearer ${githubToken}` } : {}) };
  return async (request: Request): Promise<Response> => {
    const fail = (code: string, status: number, detail: Record<string, unknown> = {}) => Response.json({ error: { code, ...detail } }, { status, headers: HEADERS });
    if (!secret || !botToken) return fail("TELEGRAM_OPERATOR_UNAVAILABLE", 503);
    if (!operatorAuthorized(request, secret)) return fail("UNAUTHORIZED", 401);
    let input: z.infer<typeof requestSchema>;
    let captions: string[] = [];
    try {
      input = requestSchema.parse(await boundedJson(request));
      if (input.images?.length) captions = albumCaptions(input.text, input.images.length);
    }
    catch { return fail("INVALID_REQUEST", 400); }
    let deployedSha: string;
    let deployedRepository: string;
    // Lookups that read 404 first and were asked again; reported even when the second answer is good.
    const lookupRetried: Array<{ step: VerificationStep; status: number }> = [];
    try {
      async function lookup(step: VerificationStep, url: string, redirect: RequestRedirect) {
        let response: Response;
        try { response = await fetcher(url, { headers: githubHeaders, cache: "no-store", redirect, signal: AbortSignal.timeout(10_000) }); }
        catch (error) { throw new VerificationFailure(step, isTimeout(error) ? "timeout" : "network"); }
        return response;
      }
      async function readJson(step: VerificationStep, response: Response) {
        try { return await response.json(); }
        catch (error) { throw new VerificationFailure(step, isTimeout(error) ? "timeout" : "json", response.status); }
      }
      async function liveFetch(url: string) {
        try { return await fetcher(url, { cache: "no-store", redirect: "error", signal: AbortSignal.timeout(10_000) }); }
        catch (error) { throw new VerificationFailure("health", isTimeout(error) ? "timeout" : "network"); }
      }
      async function canonicalRepository(step: VerificationStep = "canonicalRepository"): Promise<string> {
        const response = await lookup(step, `https://api.github.com/repositories/${REPOSITORY_ID}`, "error");
        if (!response.ok) throw httpFailure(step, response);
        const repository = await readJson(step, response);
        if (repository.id !== REPOSITORY_ID || repository.full_name !== REPOSITORY) throw new VerificationFailure(step, "untrusted", response.status);
        return repository.full_name;
      }
      let repository = await canonicalRepository("repository");
      async function github(step: VerificationStep, path: string) {
        let redirected = false;
        let retried = false;
        for (;;) {
          const response = await lookup(step, `https://api.github.com/repos/${repository}${path}`, "manual");
          if (response.status === 301 && !redirected) { redirected = true; repository = await canonicalRepository(); continue; }
          if (response.status === 404 && !retried && NOT_FOUND_RETRY_STEPS.includes(step)) {
            retried = true;
            lookupRetried.push({ step, status: 404 });
            await new Promise(resolve => setTimeout(resolve, notFoundRetryDelayMs));
            continue;
          }
          if (!response.ok) throw httpFailure(step, response, retried);
          return readJson(step, response);
        }
      }
      const [deployment, statuses, receipt] = await Promise.all([
        github("deployment", `/deployments/${input.deploymentId}`),
        github("statuses", `/deployments/${input.deploymentId}/statuses?per_page=1`),
        github("receipt", `/check-runs/${input.receiptId}`),
      ]);
      const status = statuses[0];
      const vercel = PRODUCTION_ENVIRONMENTS.includes(deployment.environment) && deployment.creator?.login === "vercel[bot]" && status?.creator?.login === "vercel[bot]";
      const payload = deployment.payload;
      const aws = deployment.environment === "AWS production" && deployment.creator?.login === "github-actions[bot]" && status?.creator?.login === "github-actions[bot]" &&
        payload && Object.keys(payload).every(key => ["provider","schemaVersion","environment","sourceSha","imageDigest","sourceRunId","workflowRunId","workflowPath","publicLive"].includes(key)) &&
        payload.provider === "aws" && payload.schemaVersion === 1 && payload.environment === "prod" && payload.sourceSha === deployment.sha && payload.publicLive === true &&
        /^sha256:[a-f0-9]{64}$/.test(payload.imageDigest ?? "") && Number.isSafeInteger(payload.sourceRunId) && payload.sourceRunId > 0 &&
        Number.isSafeInteger(payload.workflowRunId) && payload.workflowRunId > 0 && payload.workflowPath === ".github/workflows/aws-platform.yml" &&
        status.log_url === `https://github.com/${REPOSITORY}/actions/runs/${payload.workflowRunId}`;
      const dev = deployment.environment === "AWS dev" && deployment.creator?.login === "github-actions[bot]" && status?.creator?.login === "github-actions[bot]" &&
        status.environment_url === "https://dev.kyaa.io" && payload && Object.keys(payload).length === 9 &&
        Object.keys(payload).every(key => ["provider","schemaVersion","environment","sourceSha","imageDigest","sourceRunId","workflowRunId","workflowPath","publicLive"].includes(key)) &&
        payload.provider === "aws" && payload.schemaVersion === 1 && payload.environment === "dev" && payload.sourceSha === deployment.sha && payload.publicLive === false &&
        /^sha256:[a-f0-9]{64}$/.test(payload.imageDigest ?? "") && Number.isSafeInteger(payload.workflowRunId) && payload.workflowRunId > 0 &&
        payload.sourceRunId === payload.workflowRunId && payload.workflowPath === ".github/workflows/aws-platform.yml" &&
        status.log_url === `https://github.com/${REPOSITORY}/actions/runs/${payload.workflowRunId}`;
      const awsWave = deployment.environment === "AWS wave production" && deployment.creator?.login === "github-actions[bot]" && status?.creator?.login === "github-actions[bot]" &&
        status.environment_url === "https://kyaawave.com" && payload && Object.keys(payload).length === 9 &&
        Object.keys(payload).every(key => ["provider","schemaVersion","environment","site","sourceSha","artifactDigest","workflowRunId","workflowPath","publicLive"].includes(key)) &&
        payload.provider === "aws" && payload.schemaVersion === 1 && payload.environment === "prod" && payload.site === "wave" && payload.sourceSha === deployment.sha && payload.publicLive === true &&
        /^sha256:[a-f0-9]{64}$/.test(payload.artifactDigest ?? "") && Number.isSafeInteger(payload.workflowRunId) && payload.workflowRunId > 0 &&
        payload.workflowPath === ".github/workflows/kyaawave-aws.yml" && status.log_url === `https://github.com/${REPOSITORY}/actions/runs/${payload.workflowRunId}`;
      if (deployment.id !== input.deploymentId || !/^[0-9a-f]{40}$/.test(deployment.sha ?? "") ||
          status?.state !== "success" || status.environment !== deployment.environment || (!vercel && !aws && !awsWave && !dev)) return fail("DEPLOYMENT_NOT_READY", 409);
      if (dev) {
        const run = await github("run", `/actions/runs/${payload.workflowRunId}`);
        if (run.id !== payload.workflowRunId || run.repository?.id !== REPOSITORY_ID || run.repository?.full_name !== REPOSITORY || run.path !== payload.workflowPath || run.head_branch !== "main" || run.head_sha !== deployment.sha || !["push","workflow_dispatch"].includes(run.event) || !["in_progress","completed"].includes(run.status) || (run.status === "completed" && run.conclusion !== "success")) return fail("DEPLOYMENT_NOT_READY", 409);
        const health = await liveFetch("https://dev.kyaa.io/api/health/live");
        const live = await readJson("health", health);
        if (!health.ok || live.status !== "ok" || live.revision !== deployment.sha) return fail("DEPLOYMENT_NOT_READY", 409);
      }
      if (aws) {
        const run = await github("run", `/actions/runs/${payload.workflowRunId}`);
        if (run.id !== payload.workflowRunId || run.repository?.id !== REPOSITORY_ID || run.repository?.full_name !== REPOSITORY || run.path !== payload.workflowPath || run.head_branch !== "main" || !/^[a-f0-9]{40}$/.test(run.head_sha ?? "") || !["push","workflow_dispatch"].includes(run.event) || !["in_progress","completed"].includes(run.status) || (run.status === "completed" && run.conclusion !== "success")) return fail("DEPLOYMENT_NOT_READY", 409);
        const comparison = await github("compare", `/compare/${deployment.sha}...${run.head_sha}`);
        if (!["ahead","identical"].includes(comparison.status)) return fail("DEPLOYMENT_NOT_READY", 409);
        const health = await liveFetch("https://kyaa.io/api/health/live");
        const live = await readJson("health", health);
        if (!health.ok || live.status !== "ok" || live.revision !== deployment.sha) return fail("DEPLOYMENT_NOT_READY", 409);
      }
      if (awsWave) {
        const run = await github("run", `/actions/runs/${payload.workflowRunId}`);
        if (run.id !== payload.workflowRunId || run.repository?.id !== REPOSITORY_ID || run.repository?.full_name !== REPOSITORY ||
            run.path !== payload.workflowPath || run.head_branch !== "codex/kyaawave-homepage-20261018" || run.head_sha !== deployment.sha ||
            !["push","workflow_dispatch"].includes(run.event) || !["in_progress","completed"].includes(run.status) || (run.status === "completed" && run.conclusion !== "success")) return fail("DEPLOYMENT_NOT_READY", 409);
        const response = await liveFetch("https://kyaawave.com/.well-known/kyaa-wave-release.json");
        const live = await readJson("health", response);
        if (!response.ok || live.schemaVersion !== 1 || live.sourceSha !== deployment.sha || live.artifactDigest !== payload.artifactDigest) return fail("DEPLOYMENT_NOT_READY", 409);
      }
      const wave = awsWave || /^https:\/\/kyaawave-[a-z0-9]+-sallylab\.vercel\.app\/?$/.test(status.environment_url ?? "");
      if ((input.site === "dev") !== dev || (input.site === "wave") !== wave) return fail("DEPLOYMENT_NOT_READY", 409);
      const checkName = dev ? "Telegram deployment notice · DEV" : wave ? "Telegram deployment notice · kyaa wave" : "Telegram deployment notice";
      if (receipt.id !== input.receiptId || receipt.name !== checkName || receipt.app?.slug !== "github-actions" ||
          receipt.head_sha !== deployment.sha || receipt.external_id !== String(deployment.id) || receipt.status !== "in_progress") return fail("RECEIPT_NOT_RESERVED", 409);
      deployedSha = deployment.sha;
      deployedRepository = input.images?.length ? await canonicalRepository() : repository;
      if (lookupRetried.length) console.warn("DEPLOYMENT_VERIFICATION_RETRIED", { retried: lookupRetried });
    } catch (error) {
      const detail = describeVerificationFailure(error);
      console.warn("DEPLOYMENT_VERIFICATION_UNAVAILABLE", detail);
      return fail("DEPLOYMENT_VERIFICATION_UNAVAILABLE", 503, detail);
    }

    // The globally serialized CI sender owns the receipt. Never retry a POST with an uncertain result.
    try {
      let paths = input.images ?? [];
      let photos = paths.map(path => `https://raw.githubusercontent.com/${deployedRepository}/${deployedSha}/${path}`);
      const deadline = Date.now() + TELEGRAM_BUDGET_MS;
      const post = async () => {
        const method = photos.length > 1 ? "sendMediaGroup" : photos.length ? "sendPhoto" : "sendMessage";
        const content = photos.length > 1
          ? { media: photos.map((media, i) => ({ type: "photo", media, show_caption_above_media: true, ...(captions[i] !== undefined ? { caption: captions[i] } : {}) })) }
          : photos.length ? { photo: photos[0], caption: input.text, show_caption_above_media: true }
            : { text: input.text, link_preview_options: { is_disabled: true } };
        // One Telegram request keeps text and screenshots together.
        const response = await fetcher(`https://api.telegram.org/bot${botToken}/${method}`, {
          method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ chat_id: SALLY_BUG_REPORT_CHAT_ID, ...content }),
          redirect: "error", signal: AbortSignal.timeout(Math.max(deadline - Date.now(), 1)),
        });
        return { response, payload: await response.json() };
      };
      let { response, payload } = await post();
      // Telegram names the one album photo it could not download and, for that answer, sent nothing. Drop that photo and ask again,
      // reporting every dropped photo, so an unreachable screenshot does not block the whole notice. Telegram names only the first
      // failing photo per answer, so a second unreachable one needs another round; 2026-12-25 a DEV album died on the second one.
      // Any other rejection, and a fourth failing photo, stays final. Retries also stop once the shared time budget is nearly spent:
      // that answer was already received, so nothing was sent and the notice is rejected rather than uncertain.
      const skippedImages: string[] = [];
      while (skippedImages.length < MAX_DROPPED_PHOTOS) {
        const failedPhoto = payload?.ok === false && payload.error_code === 400 && photos.length > 1
          ? Number(/failed to send message #(\d+) with the error message "(?:WEBPAGE_CURL_FAILED|WEBPAGE_MEDIA_EMPTY)"/.exec(String(payload.description ?? ""))?.[1])
          : NaN;
        if (!Number.isInteger(failedPhoto) || failedPhoto < 1 || failedPhoto > photos.length) break;
        if (deadline - Date.now() < MIN_RETRY_MS) break;
        // A caption split that needs more photos than remain is a final rejection of the answer already received.
        let remaining: string[];
        try { remaining = albumCaptions(input.text, photos.length - 1); } catch { break; }
        skippedImages.push(paths[failedPhoto - 1]);
        paths = paths.filter((_, i) => i !== failedPhoto - 1);
        photos = photos.filter((_, i) => i !== failedPhoto - 1);
        captions = remaining;
        // A failed POST here throws to the outer catch: that answer is lost, so it stays uncertain.
        ({ response, payload } = await post());
      }
      if (payload?.ok === false) {
        console.warn("TELEGRAM_NOTICE_REJECTED", {
          code: payload.error_code,
          description: String(payload.description ?? "").replaceAll(botToken, "[redacted]").replace(/https?:\/\/\S+/g, "[url]").slice(0, 240),
        });
        return fail("TELEGRAM_NOTICE_REJECTED", 502);
      }
      const messages = photos.length > 1 ? payload?.result : [payload?.result];
      if (!response.ok || payload?.ok !== true || !Array.isArray(messages) || messages.length !== Math.max(photos.length, 1) ||
          messages.some(message => !Number.isSafeInteger(message?.message_id) || message?.chat?.id !== SALLY_BUG_REPORT_CHAT_ID)) return fail("TELEGRAM_NOTICE_UNCERTAIN", 503);
      return Response.json({ ok: true, messageId: messages[0].message_id, chatId: SALLY_BUG_REPORT_CHAT_ID,
        ...(photos.length ? { messageIds: messages.map(message => message.message_id) } : {}),
        ...(skippedImages.length ? { skippedImages } : {}),
        ...(lookupRetried.length ? { lookupRetried } : {}) }, { headers: HEADERS });
    } catch { return fail("TELEGRAM_NOTICE_UNCERTAIN", 503); }
  };
}
