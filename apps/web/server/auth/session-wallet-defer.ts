import { SESSION_WALLET_DEFER_HEADER } from "../../features/auth/domain/session-wallet-defer";

/**
 * `SESSION_WALLET_DEFER=on|off` decides; without it the dev environment (`APP_ENV=dev`) defers and every other one does not,
 * so production keeps waiting for the wallet until its variable is set on purpose.
 */
export function sessionWalletDeferEnabled(source: Record<string, string | undefined> = process.env): boolean {
  const value = source.SESSION_WALLET_DEFER;
  if (value === "on") return true;
  if (value === "off") return false;
  return source.APP_ENV === "dev";
}

/** Only a client that sent the header gets the early answer: the mobile app and cached older bundles never send it. */
export function sessionWalletDeferRequested(headers: Headers, source: Record<string, string | undefined> = process.env): boolean {
  return headers.get(SESSION_WALLET_DEFER_HEADER) === "deferred" && sessionWalletDeferEnabled(source);
}
