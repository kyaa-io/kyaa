import "server-only";
import { z } from "zod";
import { createClient } from "@/server/data/client";
import { loadServerEnv } from "@/server/config/env";
import { DISPLAY_NAME_LOCALES, creatorNameDirectorySnapshot, replaceCreatorNameDirectory, type CreatorNameDirectory } from "@/features/fanpage/domain/creator-names";

const REFRESH_MS = 60_000;
const WAIT_MS = 1_500;
const locales = z.enum(DISPLAY_NAME_LOCALES);
const payload = z.record(z.string(), z.partialRecord(locales, z.string().max(120))).refine((all) => Object.keys(all).length <= 2000);

let loadedAt = 0;
let inflight: Promise<void> | null = null;

type Rpc = (name: string, args: Record<string, unknown>) => Promise<unknown>;

const databaseRpc: Rpc = async (name, args) => {
  const env = loadServerEnv();
  const { data, error } = await createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } }).rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
};

async function refresh(rpc: Rpc): Promise<void> {
  try {
    replaceCreatorNameDirectory(payload.parse(await rpc("read_celebrity_display_names", {})));
    loadedAt = Date.now();
  } catch {
    // 읽지 못하면 이전 값(없으면 코드 표)을 그대로 쓴다. 다음 요청에서 다시 읽는다.
  }
}

/**
 * 크리에이터의 언어별 이름을 DB 에서 읽어 creatorName() 이 쓰게 한다. 60초 안에는 다시 읽지 않고,
 * 읽는 데 1.5초가 넘으면 기다리지 않는다(이전 값 또는 코드 표로 그린다). 실패해도 화면은 그려진다.
 */
export async function loadCreatorNameDirectory(rpc: Rpc = databaseRpc, now = Date.now()): Promise<CreatorNameDirectory> {
  if (now - loadedAt >= REFRESH_MS) {
    inflight ??= refresh(rpc).finally(() => { inflight = null; });
    await Promise.race([inflight, new Promise<void>((resolve) => setTimeout(resolve, WAIT_MS).unref?.())]);
  }
  return creatorNameDirectorySnapshot();
}

/** 시험용: 읽은 시각을 지워 다음 호출이 다시 읽게 한다. */
export function resetCreatorNameDirectoryForTest(): void {
  loadedAt = 0;
  inflight = null;
}
