import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import type { AdminSession } from "../admin/admin-session-gate";
import { appOriginForRequest, bindAppOrigin, readAppOriginBinding } from "../config/app-origin";
import { commentDmScopes, verifyWebhookSignature, type CommentDmService } from "./comment-dm";
import type { InstagramConfig } from "./config";
import { constantTimeEqual } from "./crypto";
import { instagramUsername, type InstagramProvider } from "./model";
import { escapeHtml, failedPage, instagramPage, privateHeaders } from "./pages";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: privateHeaders });
const text = (body: string, status = 200) => new Response(body, { status, headers: { ...privateHeaders, "content-type": "text/plain; charset=utf-8" } });
const maxBodyBytes = 1_000_000;

export function createWebhookVerificationHandler(verifyToken: string | undefined) {
  return (request: Request) => {
    const query = new URL(request.url).searchParams;
    const challenge = query.get("hub.challenge") ?? "";
    if (!verifyToken || query.get("hub.mode") !== "subscribe" || !constantTimeEqual(query.get("hub.verify_token") ?? "", verifyToken)
      || !/^[A-Za-z0-9_-]{1,200}$/.test(challenge)) return text("forbidden", 403);
    return text(challenge);
  };
}

export function createWebhookHandler(deps: { secrets: string[]; service: Pick<CommentDmService, "receive" | "drain">; later(task: () => Promise<unknown>): void }) {
  return async (request: Request) => {
    if (Number(request.headers.get("content-length") ?? 0) > maxBodyBytes) return text("too large", 413);
    const body = new Uint8Array(await request.arrayBuffer());
    if (body.byteLength > maxBodyBytes) return text("too large", 413);
    if (!verifyWebhookSignature(body, request.headers.get("x-hub-signature-256"), deps.secrets)) return text("invalid signature", 401);
    let payload: unknown;
    try { payload = JSON.parse(Buffer.from(body).toString("utf8")); } catch { return text("invalid body", 400); }
    // A storage failure answers 503 so Meta redelivers; after 200 the comment must not be lost.
    try { await deps.service.receive(payload); } catch { return text("unavailable", 503); }
    deps.later(() => deps.service.drain().catch(() => console.warn("instagram_comment_dm_drain_failed")));
    return text("ok");
  };
}

// The connection link carries its own proof: who may be connected, until when, signed by the server.
const statePayload = z.object({ u: instagramUsername, iat: z.number().int().positive() }).strict();
const stateLifetime = 60 * 60_000;
export const isCommentDmState = (value: string | null) => value?.startsWith("dm.") ?? false;
const signature = (value: string, secret: string) => createHmac("sha256", secret).update(`comment-dm-state:${value}`).digest("base64url");

function createState(username: string, origin: string, secret: string, now: number) {
  const payload = Buffer.from(JSON.stringify({ u: username, iat: now })).toString("base64url");
  return `dm.${bindAppOrigin(`${payload}~${signature(payload, secret)}`, origin)}`;
}
function readState(state: string, origin: string, secret: string, now: number) {
  const [payload, proof, extra] = readAppOriginBinding(state.slice("dm.".length), origin).split("~");
  if (!payload || !proof || extra !== undefined || !constantTimeEqual(proof, signature(payload, secret))) throw new Error("Invalid state");
  const value = statePayload.parse(JSON.parse(Buffer.from(payload, "base64url").toString("utf8")));
  if (value.iat > now + 60_000 || value.iat + stateLifetime <= now) throw new Error("Expired state");
  return value;
}

export interface CommentDmRouteDependencies {
  config: InstagramConfig;
  provider: InstagramProvider;
  commentDm: Pick<CommentDmService, "connect">;
  authorize(request: Request): Promise<AdminSession>;
  now?: () => number;
}
function requestOrigin(request: Request, config: InstagramConfig) {
  const origin = appOriginForRequest(request, config.origin);
  return { origin, redirectUri: `${origin}/connect/instagram/callback` };
}

/** Operator-only: a one-hour Instagram consent link for one named account. */
export function createCommentDmLinkHandler(deps: CommentDmRouteDependencies) {
  return async (request: Request) => {
    try {
      const actor = await deps.authorize(request);
      if (actor.role !== "admin" && actor.role !== "operator") throw new Error("FORBIDDEN");
    } catch { return json({ error: { code: "FORBIDDEN" } }, 403); }
    try {
      const { username } = z.object({ username: instagramUsername }).strict().parse(await request.json());
      const { origin, redirectUri } = requestOrigin(request, deps.config);
      const state = createState(username, origin, deps.config.appSecret, (deps.now ?? Date.now)());
      const url = new URL(deps.provider.authorizationUrl(state, redirectUri));
      url.searchParams.set("scope", commentDmScopes.join(","));
      return json({ connectionUrl: url.toString(), expiresIn: stateLifetime / 1000 });
    } catch { return json({ error: { code: "INSTAGRAM_DM_LINK_FAILED" } }, 400); }
  };
}

export function createCommentDmCallbackHandler(deps: CommentDmRouteDependencies) {
  return async (request: Request) => {
    try {
      const query = new URL(request.url).searchParams;
      const { origin, redirectUri } = requestOrigin(request, deps.config);
      const state = readState(query.get("state") ?? "", origin, deps.config.appSecret, (deps.now ?? Date.now)());
      // hangul-ok: 운영자가 발급한 링크로만 여는 한국어 전용 연결 안내 화면(instagramPage 기본 언어 ko)
      if (query.has("error")) return instagramPage("연결을 취소했어요", "<p>Instagram 계정이 연결되지 않았어요.</p>");
      const code = z.string().min(1).max(4096).parse(query.get("code"));
      const { token, identity } = await deps.provider.exchange(code, redirectUri, commentDmScopes);
      // hangul-ok: 운영자가 발급한 링크로만 여는 한국어 전용 연결 안내 화면(instagramPage 기본 언어 ko)
      if (identity.username !== state.u) return failedPage("요청받은 Instagram 계정과 로그인한 계정이 달라 연결하지 않았어요.");
      await deps.commentDm.connect(identity, token, state.iat);
      // hangul-ok: 운영자가 발급한 링크로만 여는 한국어 전용 연결 안내 화면(instagramPage 기본 언어 ko)
      return instagramPage("Instagram을 연결했어요", `<p>@${escapeHtml(identity.username)} 게시물의 댓글에 DM을 보낼 수 있어요.</p>`);
    } catch { return failedPage(); }
  };
}
