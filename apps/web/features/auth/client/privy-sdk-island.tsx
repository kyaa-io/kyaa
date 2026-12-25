"use client";
// The only place the SDK's PrivyProvider and the mirrors are reached from the page (IMPROVE-PERF-PRIVY-DEFER-1224). privy-root.island.tsx
// imports this file as its own chunk, so a visitor with no sign-in trace never downloads the SDK.
import type { PrivyClientConfig } from "@privy-io/react-auth";
import { IslandPrivyProvider } from "@/features/auth/client/privy-provider-boundary"; // exact name: the island Vitest project swaps it
import { PrivyMirrors } from "./privy-mirrors";

/** PrivyProvider with the mirrors only. Exported for the island test root. */
export function PrivyIsland({ appId, config }: { appId: string; config: PrivyClientConfig }) {
  return <IslandPrivyProvider appId={appId} config={config}><PrivyMirrors /></IslandPrivyProvider>;
}

export default PrivyIsland;
