// 케미 놀기↔성장 탭은 화면을 떼었다 붙이므로, 이미 받은 읽기는 소유자별 저장소(resource-cache)에서 다시 쓴다.
// 쓰기(시작·끝내기·입양 등)가 지나가면 저장소가 비워지므로 바뀐 값은 다시 읽는다.
import { peekResource, shareResourceRead } from "@/components/fan-ui/resource-cache";

/** 로그인한 회원은 아이디, 비로그인은 "guest". 다른 소유자의 값이 섞이지 않게 키에 항상 넣는다. */
export const chemiKey = (owner: string, ...parts: string[]) => `chemi:${owner}:${parts.join(":")}`;

/** 아직 새것인 값. 없거나 오래됐으면 undefined. */
export function freshChemiRead<T>(key: string): T | undefined {
  const entry = peekResource(key);
  return entry?.fresh ? entry.value as T : undefined;
}

/** 새것이 있으면 그 값을, 없으면 같은 키의 진행 중 읽기에 합류하거나 한 번 읽는다. `load`가 검증까지 마친 값만 돌려줘야 한다(성공한 값만 저장된다). */
export function readChemi<T>(key: string, load: (signal: AbortSignal) => Promise<T>, waiter?: AbortSignal): Promise<T> {
  const fresh = freshChemiRead<T>(key);
  return fresh !== undefined ? Promise.resolve(fresh) : shareResourceRead(key, load, waiter);
}
