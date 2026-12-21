import "server-only";
import { createHmac } from "node:crypto";
import { z } from "zod";
import type { CommentDmAccount, CommentDmRepository, CommentDmRow } from "./comment-dm-repository";
import { constantTimeEqual, type tokenVault } from "./crypto";
import type { InstagramIdentity, InstagramProvider, InstagramToken } from "./model";

export const commentDmScopes = ["instagram_business_basic", "instagram_business_manage_comments", "instagram_business_manage_messages"];

/** Meta signs the exact bytes it sent. Instagram Login apps have two app secrets, so any configured one may match. */
export function verifyWebhookSignature(body: Uint8Array, header: string | null, secrets: string[]): boolean {
  if (!header?.startsWith("sha256=")) return false;
  return secrets.some((secret) => constantTimeEqual(header, `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`));
}

const id = z.string().regex(/^[0-9_]{1,80}$/);
const commentChange = z.object({
  field: z.literal("comments"),
  value: z.object({
    id,
    text: z.string(),
    from: z.object({ id, username: z.string().optional() }),
    media: z.object({ id }).optional(),
  }),
});
const webhookPayload = z.object({
  object: z.literal("instagram"),
  entry: z.array(z.object({
    id,
    time: z.number().int().positive(),
    changes: z.array(z.unknown()).optional(),
    field: z.string().optional(),
    value: z.unknown().optional(),
  })),
});

export type CommentEvent = { igUserId: string; commentId: string; mediaId: string | null; fromId: string; fromUsername: string; text: string; commentAt: string };

/** Anything that is not a readable comment notification is ignored, not rejected: Meta would redeliver a rejection for 36 hours. */
export function parseCommentEvents(payload: unknown): CommentEvent[] {
  const parsed = webhookPayload.safeParse(payload);
  if (!parsed.success) return [];
  return parsed.data.entry.flatMap((entry) => {
    // Meta documents both a changes[] list and, for Instagram Login, field/value directly on the entry.
    const changes = entry.changes ?? [{ field: entry.field, value: entry.value }];
    // entry.time is when Meta sent it (seconds; milliseconds on some products). A redelivery keeps the original.
    const commentAt = new Date(entry.time > 1e11 ? entry.time : entry.time * 1000).toISOString();
    return changes.flatMap((change) => {
      const comment = commentChange.safeParse(change);
      if (!comment.success) return [];
      const { value } = comment.data;
      return [{ igUserId: entry.id, commentId: value.id, mediaId: value.media?.id ?? null, fromId: value.from.id, fromUsername: (value.from.username ?? "").toLowerCase(), text: value.text, commentAt }];
    });
  });
}

const compact = (value: string) => value.normalize("NFC").replace(/[\s\u200b-\u200d\ufeff]/g, "").toLowerCase();
export const matchesKeyword = (text: string, keyword: string) => compact(text).includes(compact(keyword));

export function commentDmLink(targetUrl: string, campaign: string): string {
  const url = new URL(targetUrl);
  url.searchParams.set("utm_source", "instagram");
  url.searchParams.set("utm_medium", "dm");
  url.searchParams.set("utm_campaign", campaign);
  return url.toString();
}

/** A private reply is addressed to the comment, not to a user. */
export function privateReplyBody(commentId: string, account: Pick<CommentDmAccount, "message_text" | "button_label" | "target_url" | "utm_campaign">) {
  return {
    recipient: { comment_id: commentId },
    message: {
      attachment: {
        type: "template",
        payload: {
          template_type: "button",
          text: account.message_text,
          buttons: [{ type: "web_url", url: commentDmLink(account.target_url, account.utm_campaign), title: account.button_label }],
        },
      },
    },
  };
}

// Minutes to wait after each failed attempt. Together they outlast the one-hour rate window.
const retryMinutes = [1, 5, 15, 30, 60];
// Graph API throttling codes.
const throttled = new Set([4, 17, 32, 613]);
const sendResponse = z.object({ message_id: z.string().min(1).max(1000) });
const errorResponse = z.object({ error: z.object({ code: z.number().int(), error_subcode: z.number().int().optional(), is_transient: z.boolean().optional() }) });

export type SendResult = { status: "sent"; messageId: string } | { status: "retry" | "failed"; reason: string };

export async function sendPrivateReply(
  input: { graphVersion: string; igUserId: string; accessToken: string; body: unknown },
  transport: typeof fetch = fetch,
): Promise<SendResult> {
  let response: Response;
  let body: unknown;
  try {
    response = await transport(`https://graph.instagram.com/${input.graphVersion}/${input.igUserId}/messages`, {
      method: "POST",
      headers: { authorization: `Bearer ${input.accessToken}`, "content-type": "application/json" },
      body: JSON.stringify(input.body),
      cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
    });
    body = await response.json().catch(() => null);
  } catch {
    // Meta accepts one private reply per comment, so retrying an unknown outcome cannot send twice.
    return { status: "retry", reason: "transport_error" };
  }
  const sent = sendResponse.safeParse(body);
  if (response.ok && sent.success) return { status: "sent", messageId: sent.data.message_id };
  const error = errorResponse.safeParse(body).data?.error;
  const reason = error ? `api_${error.code}${error.error_subcode ? `_${error.error_subcode}` : ""}` : `http_${response.status}`;
  const temporary = response.status === 429 || response.status >= 500 || error?.is_transient === true || (error !== undefined && throttled.has(error.code));
  return { status: temporary ? "retry" : "failed", reason };
}

const tokenBinding = (account: Pick<CommentDmAccount, "ig_scoped_id" | "ig_user_id">) => `dm:${account.ig_scoped_id}:${account.ig_user_id}`;

export function createCommentDmService(deps: {
  repository: CommentDmRepository;
  provider: Pick<InstagramProvider, "refresh">;
  vault: ReturnType<typeof tokenVault>;
  graphVersion: string;
  transport?: typeof fetch;
  now?: () => number;
}) {
  const { repository, provider, vault, graphVersion } = deps;
  const transport = deps.transport ?? fetch;
  const now = deps.now ?? Date.now;

  async function deliver(row: CommentDmRow, account: CommentDmAccount): Promise<SendResult> {
    if (Date.parse(account.token_expires_at) <= now()) return { status: "failed", reason: "token_expired" };
    const accessToken = vault.open(account.token_ciphertext, tokenBinding(account));
    return sendPrivateReply({ graphVersion, igUserId: account.ig_user_id, accessToken, body: privateReplyBody(row.comment_id, account) }, transport);
  }

  return {
    /** Stores matching comments. Returns once they are durable; sending happens in drain(). */
    async receive(payload: unknown): Promise<void> {
      const events = parseCommentEvents(payload);
      if (!events.length) return;
      const accounts = new Map((await repository.accounts([...new Set(events.map((event) => event.igUserId))])).map((account) => [account.ig_user_id, account]));
      const rows = events.flatMap((event) => {
        const account = accounts.get(event.igUserId);
        // Never answer the account's own comments or replies: that is how a reply loop starts.
        if (!account || event.fromId === account.ig_user_id || event.fromId === account.ig_scoped_id || event.fromUsername === account.username) return [];
        if (!matchesKeyword(event.text, account.keyword)) return [];
        return [{ comment_id: event.commentId, ig_user_id: account.ig_user_id, media_id: event.mediaId, comment_at: event.commentAt }];
      });
      if (rows.length) await repository.enqueue(rows);
    },

    async drain(): Promise<number> {
      let handled = 0;
      // Bounded so one request cannot run for long; the scheduled task picks up the rest.
      for (let batch = 0; batch < 10; batch += 1) {
        const rows = await repository.claim(20);
        if (!rows.length) break;
        const accounts = new Map((await repository.accounts([...new Set(rows.map((row) => row.ig_user_id))])).map((account) => [account.ig_user_id, account]));
        for (const row of rows) {
          const account = accounts.get(row.ig_user_id);
          let result: SendResult;
          try {
            result = account ? await deliver(row, account) : { status: "failed", reason: "account_unavailable" };
          } catch {
            result = { status: "failed", reason: "token_unreadable" };
          }
          const delay = result.status === "retry" ? retryMinutes[row.attempts - 1] : undefined;
          await repository.finish(row, result.status === "sent"
            ? { status: "sent", reason: null, message_id: result.messageId, finished_at: new Date(now()).toISOString() }
            : delay !== undefined
              ? { status: "pending", reason: result.reason, next_attempt_at: new Date(now() + delay * 60_000).toISOString() }
              : { status: "failed", reason: result.reason, finished_at: new Date(now()).toISOString() });
          handled += 1;
        }
      }
      return handled;
    },

    /** Subscribes the account to comment notifications and stores its encrypted token. Settings of a known account are kept. */
    async connect(identity: InstagramIdentity, token: InstagramToken, authorizationStartedAt: number): Promise<void> {
      const query = new URLSearchParams({ subscribed_fields: "comments" });
      const response = await transport(`https://graph.instagram.com/${graphVersion}/${identity.user_id}/subscribed_apps?${query}`, {
        method: "POST", headers: { authorization: `Bearer ${token.accessToken}` },
        cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000),
      });
      const subscribed = z.object({ success: z.literal(true) }).safeParse(await response.json().catch(() => null));
      if (!response.ok || !subscribed.success) throw new Error("Instagram comment subscription failed");
      const account = { ig_user_id: identity.user_id, ig_scoped_id: identity.id };
      await repository.saveAccount({
        ...account, username: identity.username,
        token_ciphertext: vault.seal(token.accessToken, tokenBinding(account)),
        token_issued_at: new Date(now()).toISOString(),
        token_expires_at: new Date(now() + token.expiresIn * 1000).toISOString(),
        authorization_started_at: new Date(authorizationStartedAt).toISOString(),
      });
    },

    /** Long-lived tokens last 60 days; refresh in the last 7 (Meta requires them to be at least a day old). */
    async refreshTokens(): Promise<number> {
      let refreshed = 0;
      const due = await repository.expiring(new Date(now() + 7 * 86_400_000).toISOString(), new Date(now() - 86_400_000).toISOString());
      for (const account of due) {
        try {
          if (Date.parse(account.token_expires_at) <= now()) continue;
          const token = await provider.refresh(vault.open(account.token_ciphertext, tokenBinding(account)));
          await repository.saveToken(account.ig_user_id, {
            token_ciphertext: vault.seal(token.accessToken, tokenBinding(account)),
            token_issued_at: new Date(now()).toISOString(),
            token_expires_at: new Date(now() + token.expiresIn * 1000).toISOString(),
          });
          refreshed += 1;
        } catch {
          console.warn("instagram_comment_dm_refresh_failed", { igUserId: account.ig_user_id });
        }
      }
      return refreshed;
    },
  };
}
export type CommentDmService = ReturnType<typeof createCommentDmService>;
