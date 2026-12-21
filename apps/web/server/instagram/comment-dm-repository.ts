import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

const accountSchema = z.object({
  ig_user_id: z.string(),
  ig_scoped_id: z.string(),
  username: z.string(),
  token_ciphertext: z.string(),
  token_expires_at: z.string(),
  keyword: z.string(),
  message_text: z.string(),
  button_label: z.string(),
  target_url: z.string(),
  utm_campaign: z.string(),
});
export type CommentDmAccount = z.infer<typeof accountSchema>;
const rowSchema = z.object({ comment_id: z.string(), ig_user_id: z.string(), attempts: z.number().int() });
export type CommentDmRow = z.infer<typeof rowSchema>;

export type CommentDmToken = { token_ciphertext: string; token_issued_at: string; token_expires_at: string };
export interface CommentDmRepository {
  accounts(igUserIds: string[]): Promise<CommentDmAccount[]>;
  enqueue(rows: Array<{ comment_id: string; ig_user_id: string; media_id: string | null; comment_at: string }>): Promise<void>;
  claim(limit: number): Promise<CommentDmRow[]>;
  finish(row: CommentDmRow, patch: Record<string, unknown>): Promise<void>;
  saveAccount(account: CommentDmToken & { ig_user_id: string; ig_scoped_id: string; username: string; authorization_started_at: string }): Promise<void>;
  expiring(expiresBefore: string, issuedBefore: string): Promise<CommentDmAccount[]>;
  saveToken(igUserId: string, token: CommentDmToken): Promise<void>;
}

const columns = Object.keys(accountSchema.shape).join(",");

export function createCommentDmRepository(db: Pick<SupabaseClient, "from" | "rpc">): CommentDmRepository {
  // Supabase messages can contain SQL row values. Do not surface or log them.
  async function result<T>(query: PromiseLike<{ data: T; error: unknown }>): Promise<T> {
    const { data, error } = await query;
    if (error) throw new Error("Instagram comment DM storage unavailable");
    return data;
  }
  return {
    async accounts(igUserIds) {
      return z.array(accountSchema).parse(await result(db.from("instagram_dm_accounts").select(columns).in("ig_user_id", igUserIds).eq("enabled", true)));
    },
    async enqueue(rows) {
      // comment_id is the primary key: a redelivered notification changes nothing.
      await result(db.from("instagram_comment_dms").upsert(rows, { onConflict: "comment_id", ignoreDuplicates: true }));
    },
    async claim(limit) {
      return z.array(rowSchema).parse(await result(db.rpc("instagram_dm_claim", { p_limit: limit })));
    },
    async finish(row, patch) {
      await result(db.from("instagram_comment_dms").update({ ...patch, lease_until: null })
        .eq("comment_id", row.comment_id).eq("status", "sending").eq("attempts", row.attempts));
    },
    async saveAccount(account) {
      // Only the listed columns change on reconnect, so edited keyword, copy and link survive.
      await result(db.from("instagram_dm_accounts").upsert(account, { onConflict: "ig_user_id" }));
    },
    async expiring(expiresBefore, issuedBefore) {
      return z.array(accountSchema).parse(await result(db.from("instagram_dm_accounts").select(columns)
        .eq("enabled", true).lt("token_expires_at", expiresBefore).lt("token_issued_at", issuedBefore)));
    },
    async saveToken(igUserId, token) {
      await result(db.from("instagram_dm_accounts").update(token).eq("ig_user_id", igUserId));
    },
  };
}
