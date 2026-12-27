import "server-only";

/**
 * Per-account cap on concurrent heavy reads (the creator feed, my summary, community stamps).
 *
 * 12/27 21:59 one signed-in account sent these reads 4–14 times over with the same arguments; on the two-CPU
 * production database each one then took 3–8s and sixteen hit the 8s statement limit. Normal page flipping keeps at
 * most 2 feed reads and 1 of each other read running per account (390 and 1440, ten creator pages 5s apart), so
 * 4 leaves room for two tabs and stops a pile-up before it reaches the database.
 *
 * The count lives in this process. Production runs several web tasks behind the load balancer and each counts on its
 * own, so one account can hold up to 4 per route on every task. It bounds a pile-up; it is not an exact global limit.
 */
export type HeavyReadRoute = "feed" | "summary" | "stamps";

export const HEAVY_READ_CONCURRENCY = 4;
export const HEAVY_READ_RETRY_AFTER_SECONDS = 3;

const running = new Map<string, number>();

/** Take a slot for this account and route, or null when the account already has the cap running. Call the release once. */
export function enterHeavyRead(route: HeavyReadRoute, appUserId: string): (() => void) | null {
  const key = `${route}:${appUserId}`;
  const count = running.get(key) ?? 0;
  if (count >= HEAVY_READ_CONCURRENCY) return null;
  running.set(key, count + 1);
  let released = false;
  return () => {
    if (released) return;
    released = true;
    const left = (running.get(key) ?? 1) - 1;
    if (left > 0) running.set(key, left);
    else running.delete(key);
  };
}

/** The answer over the cap: no database read was made, and the reader may try again after Retry-After. */
export function heavyReadBusy(route: HeavyReadRoute, headers: Record<string, string>): Response {
  console.warn("heavy_read_busy", { route, status: 429 });
  return Response.json({ error: { code: "HEAVY_READ_BUSY" } }, {
    status: 429,
    headers: { ...headers, "retry-after": String(HEAVY_READ_RETRY_AFTER_SECONDS) },
  });
}

/** Run `read` holding a slot, or answer 429 without running it. */
export async function withHeavyReadSlot(route: HeavyReadRoute, appUserId: string, headers: Record<string, string>, read: () => Promise<Response>): Promise<Response> {
  const release = enterHeavyRead(route, appUserId);
  if (!release) return heavyReadBusy(route, headers);
  try {
    return await read();
  } finally {
    release();
  }
}
