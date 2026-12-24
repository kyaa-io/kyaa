"use client";
// The app's auth root. Cognito mode (PRIVY-EXIT-0005): kyaa's own Cognito-backed server session, no third-party auth
// SDK. Privy mode (AUTH_PROVIDER=privy, PRIVY-RESTORE-1115): the Privy island and bridge, loaded as a separate chunk
// so Cognito pages never download it. Both wrap the avatar bridge and the session transition owner.
import dynamic from "next/dynamic";
import { useEffect, type ReactNode } from "react";
import { AvatarSessionBridge } from "@/components/avatar-session-bridge";
import { ByUsSessionProvider } from "@/components/byus-session-provider";
import { installResourceWriteWatch } from "@/components/fan-ui/resource-cache";
import { CognitoAuthProvider } from "./cognito-auth";

// Two entries of the same root: the first carries the sign-in SDK in its chunk (member, login page), the second leaves it for later.
const PrivyAuthRootWithSdk = dynamic(() => import("./privy-root-with-sdk.island"));
const PrivyAuthRootSdkLater = dynamic(() => import("./privy-root.island"));

export function AuthRoot({ authProvider = "cognito", privyAppId = "", appleLoginEnabled = false, testAccountLoginEnabled = false, privySdkWanted = true, children }: {
  authProvider?: "privy" | "cognito";
  privyAppId?: string;
  appleLoginEnabled?: boolean;
  testAccountLoginEnabled?: boolean;
  /** Privy mode: false lets a visitor with no sign-in trace skip the sign-in SDK (privy-sdk-demand.ts). */
  privySdkWanted?: boolean;
  children: ReactNode;
}) {
  useEffect(() => installResourceWriteWatch(), []);
  if (authProvider === "privy") {
    const PrivyAuthRoot = privySdkWanted ? PrivyAuthRootWithSdk : PrivyAuthRootSdkLater;
    return <PrivyAuthRoot appId={privyAppId} appleLoginEnabled={appleLoginEnabled} testAccountLoginEnabled={testAccountLoginEnabled} sdkWanted={privySdkWanted}>
      <ByUsSessionProvider>{children}</ByUsSessionProvider>
    </PrivyAuthRoot>;
  }
  return <CognitoAuthProvider><AvatarSessionBridge><ByUsSessionProvider>{children}</ByUsSessionProvider></AvatarSessionBridge></CognitoAuthProvider>;
}
