import { createHash } from "node:crypto";
import { z } from "zod";
import type { WebPushDigestMessage, WebPushDigestTarget } from "./adapters/web-push-sender.js";
import { createWorkerClient, type WorkerDataClient } from "./data-client.js";
import { NotificationDeliveryError } from "./notification-domain.js";
import type { NotificationWorkerEnv } from "./notification-env.js";

// WEB-PUSH-ENABLE-1129. The database decides who gets a push, when, and how many (post news takes the one promotional
// slot of the local day, a raffle result alone does not; marked ads are left out; none at night); this file only words it and sends it.
const digest = z.object({
  digestId: z.uuid(),
  appUserId: z.uuid(),
  locale: z.enum(["ko", "en"]),
  raffleResult: z.boolean(),
  postCount: z.number().int().min(0),
  creatorName: z.string().nullable(),
  postTitle: z.string().nullable(),
  postSnippet: z.string().nullable(),
  advertising: z.boolean(),
  subscriptions: z.array(z.object({ endpoint: z.string(), p256dh: z.string(), authSecret: z.string() })),
});
export type WebPushDigest = z.infer<typeof digest>;

const copy = {
  ko: {
    raffleTitle: "응모 결과가 나왔어요",
    raffleBody: "내 응모 결과를 확인하세요.",
    raffleWithPosts: (n: number) => `최애 새 글 ${n}개도 있어요.`,
    morePosts: (n: number, title: string) => `새 글 ${n}개 · ${title}`,
    fallbackTitle: "최애 새 글이 올라왔어요",
    ad: "(광고) ",
  },
  en: {
    raffleTitle: "Your raffle result is in",
    raffleBody: "See how it went.",
    raffleWithPosts: (n: number) => `${n} new post${n === 1 ? "" : "s"} from your favorite, too.`,
    morePosts: (n: number, title: string) => `${n} new posts · ${title}`,
    fallbackTitle: "New post from your favorite",
    ad: "(Ad) ",
  },
} as const;

const BODY_LIMIT = 140;
const clip = (text: string) => (text.length <= BODY_LIMIT ? text : `${text.slice(0, BODY_LIMIT - 1)}…`);

/** Creator words stay as they were written (title first, then the start of the body). Only our own wording is translated. */
export function webPushDigestMessage(item: WebPushDigest): WebPushDigestMessage {
  const t = copy[item.locale];
  const prefix = item.advertising ? t.ad : "";
  const title = (item.postTitle ?? "").trim();
  const snippet = (item.postSnippet ?? "").trim();
  if (item.raffleResult)
    return {
      digestId: item.digestId,
      title: prefix + t.raffleTitle,
      body: item.postCount > 0 ? t.raffleWithPosts(item.postCount) : t.raffleBody,
    };
  const preview = !title ? snippet : !snippet ? title : snippet.startsWith(title) ? snippet : `${title}\n${snippet}`;
  return {
    digestId: item.digestId,
    title: prefix + ((item.creatorName ?? "").trim() || t.fallbackTitle),
    body: clip(item.postCount > 1 ? t.morePosts(item.postCount, title || snippet) : preview),
  };
}

export type WebPushDigestSender = {
  sendDigest(target: WebPushDigestTarget, message: WebPushDigestMessage): Promise<void>;
};

export async function runWebPushDigestOnce(
  env: NotificationWorkerEnv,
  sender: WebPushDigestSender,
  client?: Pick<WorkerDataClient, "rpc">,
  now: () => string = () => new Date().toISOString(),
): Promise<number> {
  if (env.WEB_PUSH_DIGEST_MODE !== "enabled") return 0;
  const db = client ?? createWorkerClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, env, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const workerId = `${env.NOTIFICATION_WORKER_ID.replace(/[^A-Za-z0-9:._-]/g, "-").slice(0, 100)}:web-push-digest`;
  const claimed = await db.rpc("claim_web_push_digests", {
    p_worker_id: workerId,
    p_batch_size: Math.min(env.NOTIFICATION_WORKER_BATCH_SIZE, 100),
    p_lease_seconds: env.NOTIFICATION_WORKER_LEASE_SECONDS,
    p_now: now(),
  });
  if (claimed.error) throw new Error("WEB_PUSH_DIGEST_UNAVAILABLE");
  const items = z.array(digest).parse(claimed.data);
  let sent = 0;
  for (const item of items) {
    const message = webPushDigestMessage(item);
    let delivered = false;
    let lastCode = "WEB_PUSH_NO_SUBSCRIPTION";
    for (const target of item.subscriptions) {
      try {
        await sender.sendDigest(target, message);
        delivered = true;
      } catch (error) {
        const failure = error instanceof NotificationDeliveryError ? error : new NotificationDeliveryError("UNEXPECTED_PUSH_ERROR", true);
        lastCode = failure.code;
        // A gone subscription is switched off so it is not tried again and counts as a turn-off.
        if (failure.disableSubscription)
          await db.rpc("fan_web_disable_push_subscription", {
            p_app_user_id: item.appUserId,
            p_endpoint_hash: createHash("sha256").update(target.endpoint).digest("hex"),
          });
      }
    }
    const finished = await db.rpc("finish_web_push_digest", {
      p_digest_id: item.digestId,
      p_worker_id: workerId,
      p_delivered: delivered,
      p_error: delivered ? null : lastCode,
    });
    if (finished.error) throw new Error("WEB_PUSH_DIGEST_UNAVAILABLE");
    if (delivered) sent += 1;
  }
  return sent;
}
