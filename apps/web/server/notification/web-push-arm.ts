import { createHash } from "node:crypto";

/** 회원 ID 해시 50:50. 0인 쪽에만 허락을 묻는다. DB의 web_push_arm()과 같은 값이다(sha256 첫 바이트의 홀짝). */
export function webPushArm(appUserId: string): 0 | 1 {
  return (createHash("sha256").update(appUserId).digest()[0] % 2) as 0 | 1;
}
