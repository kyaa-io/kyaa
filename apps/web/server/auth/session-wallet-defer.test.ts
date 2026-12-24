import { describe, expect, it } from "vitest";
import { sessionWalletDeferEnabled, sessionWalletDeferRequested } from "./session-wallet-defer";

const sent = new Headers({ "X-Kyaa-Session-Wallet": "deferred" });

describe("session wallet defer switch", () => {
  it.each([
    ["dev environment, nothing set", { APP_ENV: "dev" }, true],
    ["prod, nothing set", { APP_ENV: "prod" }, false],
    ["staging, nothing set", { APP_ENV: "staging" }, false],
    ["no environment name (local, tests)", {}, false],
    ["prod switched on on purpose", { APP_ENV: "prod", SESSION_WALLET_DEFER: "on" }, true],
    ["dev switched off", { APP_ENV: "dev", SESSION_WALLET_DEFER: "off" }, false],
    ["an unknown value falls back to the environment default", { APP_ENV: "prod", SESSION_WALLET_DEFER: "yes" }, false],
  ])("%s", (_name, source, enabled) => {
    expect(sessionWalletDeferEnabled(source)).toBe(enabled);
  });

  it("defers only for a request that sent the header and only while the switch is on", () => {
    expect(sessionWalletDeferRequested(sent, { APP_ENV: "dev" })).toBe(true);
    expect(sessionWalletDeferRequested(new Headers(), { APP_ENV: "dev" })).toBe(false);
    expect(sessionWalletDeferRequested(new Headers({ "X-Kyaa-Session-Wallet": "other" }), { APP_ENV: "dev" })).toBe(false);
    expect(sessionWalletDeferRequested(sent, { APP_ENV: "prod" })).toBe(false);
    expect(sessionWalletDeferRequested(sent, { APP_ENV: "dev", SESSION_WALLET_DEFER: "off" })).toBe(false);
  });
});
