"use client";
// The one owner of an extra sign-in step (LOGIN-X-EMAIL-ROUTES-1129). The refusal arrives after LoginPage has already left
// for the destination, so where the fan is at that moment depends on timing and on how the page rewrites its address.
// While the session asks for a step, this replaces the whole route (header, page and login modal included) with it: the
// same single step on every address, with no move to /login that @modal could draw a second time. It sits outside
// PersistentFanLayout so it stays mounted while pages change.
import dynamic from "next/dynamic";
import { useRef, type ReactNode } from "react";
import { isLoginStepError, useByUsSession } from "./byus-session-provider";

// Loaded only when a sign-in needs it, so pages do not carry the step and its copy.
const LoginSessionStep = dynamic(() => import("./login-session-step"));

export function LoginStepGate({ children }: { children: ReactNode }) {
  const { error } = useByUsSession();
  const emailRetryRef = useRef<string | null>(null);
  return isLoginStepError(error) ? <LoginSessionStep emailRetryRef={emailRetryRef} /> : <>{children}</>;
}
