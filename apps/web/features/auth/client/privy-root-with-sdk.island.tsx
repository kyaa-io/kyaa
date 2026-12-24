"use client";
// The privy-mode root for a page the server knows needs the sign-in SDK (a member's cookie, the login and admin pages). It imports the SDK
// side statically, so the SDK's scripts are in the first HTML exactly as before the deferral (IMPROVE-PERF-PRIVY-DEFER-1224).
import PrivyAuthRoot, { type PrivyAuthRootProps } from "./privy-root.island";
import { PrivyIsland } from "./privy-sdk-island";

export default function PrivyAuthRootWithSdk(props: Omit<PrivyAuthRootProps, "sdkIsland">) {
  return <PrivyAuthRoot {...props} sdkWanted={true} sdkIsland={PrivyIsland} />;
}
