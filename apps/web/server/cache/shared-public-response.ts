import "server-only";
import { createShortSharedCache, ShortSharedCacheTimeoutError, type ShortSharedCache, type ShortSharedCacheOptions } from "./short-shared-cache";

type Stored = { status: number; headers: [string, string][]; body: string };
class FailedAnswer extends Error { constructor(readonly answer: Stored) { super(`status ${answer.status}`); } }

const store = async (response: Response): Promise<Stored> => ({ status: response.status, headers: [...response.headers], body: await response.text() });
const replay = (answer: Stored) => new Response(answer.body, { status: answer.status, headers: answer.headers });

/**
 * One public API answer shared by every signed-out caller of the same address in this task (see short-shared-cache.ts for the fallbacks).
 * Only a 2xx answer is kept. A failed answer goes back as it came to the callers that waited on it and is not kept, so the next caller tries again
 * (after the cooldown, the last good answer stands in, if there is one).
 */
export function createSharedPublicResponses(options: ShortSharedCacheOptions) {
  const cache: ShortSharedCache<Stored> = createShortSharedCache<Stored>({ maxEntries: 64, ...options });
  return {
    async read(key: string, produce: () => Promise<Response>): Promise<Response> {
      try {
        return replay(await cache.read(key, async () => {
          const answer = await store(await produce());
          if (answer.status < 200 || answer.status > 299) throw new FailedAnswer(answer);
          return answer;
        }));
      } catch (error) {
        if (error instanceof FailedAnswer) return replay(error.answer);
        // No answer in time and nothing older to stand in: a short "try later", not a server error.
        if (error instanceof ShortSharedCacheTimeoutError) return Response.json({ error: { code: "TEMPORARILY_UNAVAILABLE" } }, { status: 503, headers: { "cache-control": "no-store" } });
        throw error;
      }
    },
    clear() { cache.clear(); },
  };
}

/** The address as a key: path and query with the query keys sorted, so the same question in another order shares the answer. */
export function publicResponseKey(request: Request) {
  const url = new URL(request.url);
  url.searchParams.sort();
  return `${url.pathname}?${url.searchParams.toString()}`;
}
