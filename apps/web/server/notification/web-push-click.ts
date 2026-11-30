import "server-only";
import { z } from "zod";
import { createClient } from "@/server/data/client";
import { loadServerEnv } from "../config/env";

type Rpc = { rpc(name: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: unknown }> };

const noStore = { "cache-control": "no-store", "referrer-policy": "no-referrer" } as const;
const back = (path: string) => new Response(null, { status: 302, headers: { ...noStore, location: path } });

/**
 * 브라우저 알림(최애 새 글·응모 결과)을 눌렀을 때 거치는 길: 첫 클릭 시각을 남기고, 서버가 보내면서 저장한 쪽으로 보낸다.
 * 주소의 id는 추측할 수 없는 값이고 이동할 곳은 DB에 저장된 경로뿐이라, 주소로 다른 곳을 지정할 수 없다. 못 찾으면 홈으로 간다.
 */
export function createWebPushClickHandler(db: Rpc) {
  return async (_request: Request, id: string) => {
    if (!z.uuid().safeParse(id).success) return back("/");
    try {
      const { data, error } = await db.rpc("web_push_record_click", { p_digest_id: id });
      return back(!error && typeof data === "string" && /^\/[A-Za-z0-9/_-]*$/.test(data) && !data.startsWith("//") ? data : "/");
    } catch {
      return back("/");
    }
  };
}

export function createWebPushClickHandlerFromEnvironment() {
  const env = loadServerEnv();
  return createWebPushClickHandler(createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  }));
}
