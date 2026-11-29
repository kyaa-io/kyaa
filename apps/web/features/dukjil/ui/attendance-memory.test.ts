import { beforeEach, expect, it } from "vitest";
import { attendedBefore, rememberAttended } from "./attendance-memory";

beforeEach(() => window.localStorage.clear());

// ownerKey 는 "계정:세션 번호"다. 세션 번호는 로그인한 접속에서 1 이상, 다음에 새로 열면 0이다(components/byus-session-provider.tsx).
it("로그인한 접속에서 남긴 출석 기록을 다음에 새로 연 접속에서도 읽는다", () => {
  rememberAttended("did:privy:member:1", "aespa", "2026-11-04");
  expect(attendedBefore("did:privy:member:0", "aespa")).toBe(true);
});

it("다른 계정과 다른 페이지의 기록은 읽지 않는다", () => {
  rememberAttended("did:privy:member:0", "aespa", "2026-11-04");
  expect(attendedBefore("did:privy:other:0", "aespa")).toBe(false);
  expect(attendedBefore("did:privy:member:0", "nmixx")).toBe(false);
});
