import { createHmac, randomBytes } from "node:crypto";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { commentDmLink, createCommentDmService, matchesKeyword, parseCommentEvents, privateReplyBody, sendPrivateReply, verifyWebhookSignature } from "./comment-dm";
import type { CommentDmAccount, CommentDmRepository, CommentDmRow } from "./comment-dm-repository";
import { createCommentDmCallbackHandler, createCommentDmLinkHandler, createWebhookHandler, createWebhookVerificationHandler, type CommentDmRouteDependencies } from "./comment-dm-routes";
import { tokenVault } from "./crypto";

const secret = "instagram-app-secret-for-tests";
const sign = (body: string, key = secret) => `sha256=${createHmac("sha256", key).update(body).digest("hex")}`;
const vault = tokenVault(randomBytes(32).toString("base64"));
const now = Date.parse("2026-12-21T12:00:00Z");

const account: CommentDmAccount = {
  ig_user_id: "17841400000000001", ig_scoped_id: "900000000000001", username: "sallylab_official",
  token_ciphertext: vault.seal("long-token", "dm:900000000000001:17841400000000001"), token_expires_at: "2027-02-01T00:00:00Z",
  keyword: "오늘정보", message_text: "안내 문구", button_label: "kyaa에서 보기", target_url: "https://kyaa.io/", utm_campaign: "ig_comment_dm",
};
const comment = (over: Record<string, unknown> = {}) => ({
  id: "17900000000000001", text: "오늘 정보 주세요", from: { id: "555", username: "fan.one" }, media: { id: "17800000000000001", media_product_type: "FEED" }, ...over,
});
const notification = (...values: unknown[]) => ({
  object: "instagram",
  entry: [{ id: account.ig_user_id, time: Math.floor(now / 1000), changes: values.map((value) => ({ field: "comments", value })) }],
});

function repository(rows: CommentDmRow[] = []) {
  let claimed = false;
  return {
    accounts: vi.fn(async () => [account]),
    enqueue: vi.fn(async () => undefined),
    claim: vi.fn(async () => { if (claimed) return []; claimed = true; return rows; }),
    finish: vi.fn(async () => undefined),
    saveAccount: vi.fn(async () => undefined),
    expiring: vi.fn(async (): Promise<CommentDmAccount[]> => []),
    saveToken: vi.fn(async () => undefined),
  } satisfies CommentDmRepository;
}
const service = (repo: CommentDmRepository, transport: typeof fetch = vi.fn()) =>
  createCommentDmService({ repository: repo, provider: { refresh: vi.fn() }, vault, graphVersion: "v27.0", transport, now: () => now });

describe("webhook signature", () => {
  const body = JSON.stringify({ object: "instagram" });
  it("accepts the HMAC of the exact bytes with any configured app secret", () => {
    expect(verifyWebhookSignature(Buffer.from(body), sign(body), [secret])).toBe(true);
    expect(verifyWebhookSignature(Buffer.from(body), sign(body, "meta-app-secret"), [secret, "meta-app-secret"])).toBe(true);
  });
  it.each([null, "", "sha256=00", sign(`${body} `), sign(body, "another-secret"), sign(body).slice("sha256=".length)])("rejects %s", (header) => {
    expect(verifyWebhookSignature(Buffer.from(body), header, [secret])).toBe(false);
  });
});

describe("comment notifications", () => {
  it("reads both documented shapes and keeps the send time", () => {
    const listed = parseCommentEvents(notification(comment()));
    const flat = parseCommentEvents({ object: "instagram", entry: [{ id: account.ig_user_id, time: now, field: "comments", value: comment() }] });
    expect(listed).toEqual([{ igUserId: account.ig_user_id, commentId: "17900000000000001", mediaId: "17800000000000001", fromId: "555", fromUsername: "fan.one", text: "오늘 정보 주세요", commentAt: new Date(now).toISOString() }]);
    expect(flat).toEqual(listed);
  });
  it("ignores other fields, other objects and unreadable changes", () => {
    expect(parseCommentEvents({ object: "page", entry: [] })).toEqual([]);
    expect(parseCommentEvents({ object: "instagram", entry: [{ id: "1", time: 1, changes: [{ field: "live_comments", value: comment() }, { field: "comments", value: {} }] }] })).toEqual([]);
    expect(parseCommentEvents({ object: "instagram", entry: [{ id: "1", time: 1, messaging: [] }] })).toEqual([]);
  });
  it.each(["오늘정보", "오늘 정보", " 오 늘 정 보 ", "저도 오늘\n정보 부탁해요!", "오늘정보".normalize("NFD")])("matches the keyword ignoring spacing: %j", (text) => {
    expect(matchesKeyword(text, "오늘정보")).toBe(true);
  });
  it.each(["오늘", "정보 오늘", "내일정보"])("does not match %s", (text) => {
    expect(matchesKeyword(text, "오늘정보")).toBe(false);
  });
});

describe("queueing", () => {
  it("queues only matching comments from other people", async () => {
    const repo = repository();
    await service(repo).receive(notification(
      comment(),
      comment({ id: "2", text: "예뻐요" }),
      comment({ id: "3", from: { id: account.ig_user_id } }),
      comment({ id: "4", from: { id: account.ig_scoped_id } }),
      comment({ id: "5", from: { id: "777", username: "Sallylab_Official" } }),
      comment({ id: "6", parent_id: "1" }),
    ));
    expect(repo.enqueue).toHaveBeenCalledWith([
      { comment_id: "17900000000000001", ig_user_id: account.ig_user_id, media_id: "17800000000000001", comment_at: new Date(now).toISOString() },
      { comment_id: "6", ig_user_id: account.ig_user_id, media_id: "17800000000000001", comment_at: new Date(now).toISOString() },
    ]);
  });
  it("stores nothing for an account that is not connected", async () => {
    const repo = repository();
    repo.accounts.mockResolvedValue([]);
    await service(repo).receive(notification(comment()));
    expect(repo.enqueue).not.toHaveBeenCalled();
  });
});

describe("private reply", () => {
  it("adds the DM UTM and keeps the page's own query and hash", () => {
    expect(commentDmLink("https://kyaa.io/", "ig_comment_dm")).toBe("https://kyaa.io/?utm_source=instagram&utm_medium=dm&utm_campaign=ig_comment_dm");
    expect(commentDmLink("https://kyaa.io/yuna?tab=feed#top", "yuna")).toBe("https://kyaa.io/yuna?tab=feed&utm_source=instagram&utm_medium=dm&utm_campaign=yuna#top");
  });
  it("posts a one-button template addressed to the comment", async () => {
    const transport = vi.fn(async (..._call: Parameters<typeof fetch>) => Response.json({ recipient_id: "526", message_id: "mid-1" }));
    await expect(sendPrivateReply({ graphVersion: "v27.0", igUserId: account.ig_user_id, accessToken: "long-token", body: privateReplyBody("123", account) }, transport)).resolves.toEqual({ status: "sent", messageId: "mid-1" });
    const [url, init] = transport.mock.calls[0];
    expect(url).toBe(`https://graph.instagram.com/v27.0/${account.ig_user_id}/messages`);
    expect(init?.method).toBe("POST");
    expect(init?.headers).toEqual({ authorization: "Bearer long-token", "content-type": "application/json" });
    expect(JSON.parse(String(init?.body))).toEqual({
      recipient: { comment_id: "123" },
      message: { attachment: { type: "template", payload: { template_type: "button", text: "안내 문구", buttons: [
        { type: "web_url", url: "https://kyaa.io/?utm_source=instagram&utm_medium=dm&utm_campaign=ig_comment_dm", title: "kyaa에서 보기" },
      ] } } },
    });
  });
  it.each([
    [429, {}, "retry", "http_429"],
    [500, {}, "retry", "http_500"],
    [400, { error: { code: 613 } }, "retry", "api_613"],
    [400, { error: { code: 2, is_transient: true } }, "retry", "api_2"],
    [400, { error: { code: 100, error_subcode: 2534023, message: "secret detail" } }, "failed", "api_100_2534023"],
    [401, { error: { code: 190 } }, "failed", "api_190"],
  ])("classifies HTTP %i %j", async (status, body, outcome, reason) => {
    const transport = vi.fn(async () => Response.json(body, { status }));
    await expect(sendPrivateReply({ graphVersion: "v27.0", igUserId: "1", accessToken: "t", body: {} }, transport)).resolves.toEqual({ status: outcome, reason });
  });
  it("retries when the request never got an answer", async () => {
    const transport = vi.fn(async () => { throw new Error("timeout"); });
    await expect(sendPrivateReply({ graphVersion: "v27.0", igUserId: "1", accessToken: "t", body: {} }, transport)).resolves.toEqual({ status: "retry", reason: "transport_error" });
  });
});

describe("drain", () => {
  const row = (attempts: number): CommentDmRow => ({ comment_id: "123", ig_user_id: account.ig_user_id, attempts });
  it("records a sent reply", async () => {
    const repo = repository([row(1)]);
    await service(repo, vi.fn(async () => Response.json({ message_id: "mid-1" }))).drain();
    expect(repo.finish).toHaveBeenCalledWith(row(1), { status: "sent", reason: null, message_id: "mid-1", finished_at: new Date(now).toISOString() });
  });
  it.each([[1, 1], [2, 5], [5, 60]])("waits after attempt %i for %i minutes", async (attempts, minutes) => {
    const repo = repository([row(attempts)]);
    await service(repo, vi.fn(async () => Response.json({}, { status: 429 }))).drain();
    expect(repo.finish).toHaveBeenCalledWith(row(attempts), { status: "pending", reason: "http_429", next_attempt_at: new Date(now + minutes * 60_000).toISOString() });
  });
  it("gives up after the last retry and on a permanent error", async () => {
    const exhausted = repository([row(6)]);
    await service(exhausted, vi.fn(async () => Response.json({}, { status: 429 }))).drain();
    expect(exhausted.finish).toHaveBeenCalledWith(row(6), expect.objectContaining({ status: "failed", reason: "http_429" }));
    const permanent = repository([row(1)]);
    await service(permanent, vi.fn(async () => Response.json({ error: { code: 10 } }, { status: 400 }))).drain();
    expect(permanent.finish).toHaveBeenCalledWith(row(1), expect.objectContaining({ status: "failed", reason: "api_10" }));
  });
  it("does not call Meta with an expired or unreadable token", async () => {
    for (const [broken, reason] of [[{ ...account, token_expires_at: "2026-01-01T00:00:00Z" }, "token_expired"], [{ ...account, token_ciphertext: "v1.bad.bad.bad" }, "token_unreadable"]] as const) {
      const repo = repository([row(1)]);
      repo.accounts.mockResolvedValue([broken]);
      const transport = vi.fn();
      await service(repo, transport).drain();
      expect(transport).not.toHaveBeenCalled();
      expect(repo.finish).toHaveBeenCalledWith(row(1), expect.objectContaining({ status: "failed", reason }));
    }
  });
});

describe("webhook route", () => {
  const post = (body: string, header = sign(body)) => new Request("https://dev.kyaa.test/api/instagram/webhook", { method: "POST", headers: { "x-hub-signature-256": header }, body });
  const handler = (receive = vi.fn(async () => undefined), later = vi.fn()) =>
    ({ receive, later, handle: createWebhookHandler({ secrets: [secret], service: { receive, drain: vi.fn(async () => 0) }, later }) });

  it("echoes the challenge only for the configured verify token", async () => {
    const url = (token: string) => new Request(`https://dev.kyaa.test/api/instagram/webhook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=1158201444`);
    const ok = createWebhookVerificationHandler("verify-me")(url("verify-me"));
    expect([ok.status, await ok.text()]).toEqual([200, "1158201444"]);
    expect(createWebhookVerificationHandler("verify-me")(url("wrong")).status).toBe(403);
    expect(createWebhookVerificationHandler(undefined)(url("")).status).toBe(403);
  });
  it("answers 200 after queueing and sends afterwards", async () => {
    const route = handler();
    expect((await route.handle(post(JSON.stringify(notification(comment()))))).status).toBe(200);
    expect(route.receive).toHaveBeenCalledOnce();
    expect(route.later).toHaveBeenCalledOnce();
  });
  it("rejects a wrong signature without reading the comment", async () => {
    const route = handler();
    expect((await route.handle(post("{}", sign("{ }")))).status).toBe(401);
    expect(route.receive).not.toHaveBeenCalled();
  });
  it("asks Meta to redeliver when the queue cannot be written", async () => {
    const route = handler(vi.fn(async () => { throw new Error("down"); }));
    expect((await route.handle(post("{}"))).status).toBe(503);
    expect(route.later).not.toHaveBeenCalled();
  });
});

describe("account connection", () => {
  const origin = "https://dev.kyaa.test";
  function dependencies(username = "sallylab_official", role: "admin" | "viewer" = "admin", at = now) {
    const connect = vi.fn(async () => undefined);
    const exchange = vi.fn(async () => ({ token: { accessToken: "long-token", expiresIn: 5_184_000 }, identity: { id: "9", user_id: "17", username, account_type: "BUSINESS" as const } }));
    const deps = {
      config: { appId: "1", appSecret: secret, origin, redirectUri: `${origin}/connect/instagram/callback`, encryptionKey: "", graphVersion: "v27.0", remoteRevocationVerified: false },
      provider: { authorizationUrl: (state: string, redirectUri?: string) => `https://www.instagram.com/oauth/authorize?${new URLSearchParams({ state, redirect_uri: redirectUri ?? "", scope: "instagram_business_basic" })}`, exchange },
      commentDm: { connect },
      authorize: vi.fn(async () => ({ role })),
      now: () => at,
    } as unknown as CommentDmRouteDependencies;
    return { deps, connect, exchange };
  }
  const issue = async (deps: CommentDmRouteDependencies) => createCommentDmLinkHandler(deps)(new Request(`${origin}/api/admin/instagram/dm-accounts`, { method: "POST", body: JSON.stringify({ username: "sallylab_official" }) }));
  const stateFrom = async (deps: CommentDmRouteDependencies) => new URL(((await (await issue(deps)).json()) as { connectionUrl: string }).connectionUrl);
  const callback = (deps: CommentDmRouteDependencies, state: string) => createCommentDmCallbackHandler(deps)(new Request(`${origin}/connect/instagram/callback?${new URLSearchParams({ state, code: "code-1" })}`));

  it("asks for comment and message permissions and connects the named account", async () => {
    const { deps, connect, exchange } = dependencies();
    const url = await stateFrom(deps);
    expect(url.searchParams.get("scope")).toBe("instagram_business_basic,instagram_business_manage_comments,instagram_business_manage_messages");
    expect((await callback(deps, url.searchParams.get("state")!)).status).toBe(200);
    expect(exchange).toHaveBeenCalledWith("code-1", `${origin}/connect/instagram/callback`, ["instagram_business_basic", "instagram_business_manage_comments", "instagram_business_manage_messages"]);
    expect(connect).toHaveBeenCalledWith(expect.objectContaining({ username: "sallylab_official" }), expect.anything(), now);
  });
  it("does not issue a link to a viewer", async () => {
    expect((await issue(dependencies("x", "viewer").deps)).status).toBe(403);
  });
  it("refuses another account, a changed state and an expired link", async () => {
    const other = dependencies("someone_else");
    const state = (await stateFrom(other.deps)).searchParams.get("state")!;
    expect((await callback(other.deps, state)).status).toBe(400);
    const tampered = dependencies();
    expect((await callback(tampered.deps, `${state}x`)).status).toBe(400);
    const late = dependencies("sallylab_official", "admin", now + 3_600_001);
    expect((await callback(late.deps, state)).status).toBe(400);
    for (const run of [other, tampered, late]) expect(run.connect).not.toHaveBeenCalled();
  });
  it("subscribes to comments before saving the sealed token", async () => {
    const repo = repository();
    const transport = vi.fn(async (..._call: Parameters<typeof fetch>) => Response.json({ success: true }));
    await service(repo, transport).connect({ id: "9", user_id: "17", username: "sallylab_official", account_type: "BUSINESS" }, { accessToken: "long-token", expiresIn: 5_184_000 }, now);
    expect(transport.mock.calls[0][0]).toBe("https://graph.instagram.com/v27.0/17/subscribed_apps?subscribed_fields=comments");
    expect(repo.saveAccount).toHaveBeenCalledWith(expect.objectContaining({ ig_user_id: "17", ig_scoped_id: "9", username: "sallylab_official" }));
    expect(JSON.stringify(repo.saveAccount.mock.calls)).not.toContain("long-token");
    const failing = repository();
    await expect(service(failing, vi.fn(async () => Response.json({ error: { code: 200 } }, { status: 400 }))).connect({ id: "9", user_id: "17", username: "a", account_type: "BUSINESS" }, { accessToken: "t", expiresIn: 1 }, now)).rejects.toThrow();
    expect(failing.saveAccount).not.toHaveBeenCalled();
  });
});
