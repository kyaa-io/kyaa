// A new way in or a new sign-up path must not let a member join without a first touch. If this fails, do not edit the
// lists below first: make the new screen or sign-up path record the visit (features/analytics/README.md).
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";
import { proxy } from "../../../proxy";
import { entryLanding, NOT_AN_ENTRY } from "./acquisition-attribution";
import { FIRST_TOUCH_COOKIE } from "./first-touch";

const web = join(__dirname, "../../..");
const repository = join(web, "../..");
const files = (directory: string): string[] => readdirSync(directory, { withFileTypes: true }).flatMap((entry) =>
  entry.name === "node_modules" || entry.name.startsWith(".") ? []
    : entry.isDirectory() ? files(join(directory, entry.name)) : [join(directory, entry.name)]);

/** The address a visitor would open for each page file: route groups and slots dropped, parameters filled. */
const pages = files(join(web, "app")).filter((file) => /\/page\.tsx$/.test(file)).map((file) => {
  const segments = relative(join(web, "app"), file).split("/").slice(0, -1)
    .filter((segment) => !/^[(@]/.test(segment))
    .map((segment) => (segment.startsWith("[") ? "sample" : segment));
  return `/${segments.join("/")}`;
});
const chrome = "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";

describe("every way in records a first visit", () => {
  const entries = [...new Set(pages.filter((path) => !NOT_AN_ENTRY.test(path)))];

  it("sees the app's pages", () => {
    expect(entries).toEqual(expect.arrayContaining(["/", "/s/raffle", "/login", "/sample", "/chemi"]));
  });

  it.each(entries)("%s: the server cookie and the browser record", (path) => {
    const response = proxy(new NextRequest(`https://kyaa.io${path}`, { headers: { "user-agent": chrome } }));
    expect(response.cookies.get(FIRST_TOUCH_COOKIE)).toBeDefined();
    expect(entryLanding(path)).not.toBeNull();
  });

  it("leaves out only staff tools and pass-through addresses", () => {
    const skipped = [...new Set(pages.filter((path) => NOT_AN_ENTRY.test(path)).map((path) => path.split("/")[1]))].sort();
    expect(["admin", "api", "callback", "connect", "creator", "go", "i", "o", "open-app", "operator", "t"])
      .toEqual(expect.arrayContaining(skipped));
    expect(NOT_AN_ENTRY.source).toBe("^\\/(?:api|go|i|t|o|admin|operator|creator|connect|open-app|callback)(?:\\/|$)");
  });
});

describe("every sign-up path records a first touch", () => {
  it("lets only the known database functions create a member", () => {
    const creators = new Set<string>(), callers = new Set<string>();
    for (const file of files(join(repository, "supabase/migrations")).filter((name) => name.endsWith(".sql"))) {
      for (const chunk of readFileSync(file, "utf8").split(/(?=create\s+(?:or\s+replace\s+)?function\s)/i)) {
        const name = /^create\s+(?:or\s+replace\s+)?function\s+public\.(\w+)/i.exec(chunk)?.[1];
        if (!name) continue;
        if (/insert\s+into\s+public\.app_users\s*\(/i.test(chunk)) creators.add(name);
        if (/from\s+public\.sync_privy_identity(?:_with_provider_accounts)?\s*\(/i.test(chunk)) callers.add(name);
      }
    }
    // sync_privy_identity_before_account_deletion is the body that sync_privy_identity wraps since the account-deletion
    // migration (it was renamed, then redefined without the wallet requirement). Nobody but the wrapper can run it: its
    // execute grant was revoked from every role, and `create or replace` keeps that. Every insert it makes also fires the
    // app_users_acquisition_touch trigger, so the member's line opens on this path too.
    expect([...creators].sort()).toEqual(["sync_privy_identity", "sync_privy_identity_before_account_deletion"]);
    expect([...callers].sort()).toEqual(["create_kyaa_member", "sync_privy_identity_with_provider_accounts"]);
  });

  it("lets only the known server files call them", () => {
    const found = ["app", "server", "features", "components", "lib"].flatMap((directory) => files(join(web, directory)))
      .filter((file) => /\.tsx?$/.test(file) && !/\.test\./.test(file))
      .filter((file) => {
        const source = readFileSync(file, "utf8");
        return /["'](?:sync_privy_identity\w*|create_kyaa_member)["']/.test(source)
          || /from\(["']app_users["']\)\s*\.(?:insert|upsert)\(/.test(source);
      })
      .map((file) => relative(web, file)).sort();
    // kyaa-identity.ts creates the member during the Cognito callback; the browser's session sync that follows records
    // the touch, and the database opens the member's line either way.
    expect(found).toEqual(["server/auth/cognito/kyaa-identity.ts", "server/auth/supabase-session-sync-repository.ts"]);
    expect(readFileSync(join(web, "app/api/auth/session/route.ts"), "utf8")).toMatch(/touches: signupTouches\(request\.headers/);
  });

  it("opens a line for every new account in the database itself", () => {
    const migrations = files(join(repository, "supabase/migrations")).sort().map((file) => readFileSync(file, "utf8")).join("\n");
    expect(migrations).toMatch(/create trigger app_users_acquisition_touch after insert on public\.app_users/);
    expect(migrations).not.toMatch(/drop trigger (?:if exists )?app_users_acquisition_touch\b/);
  });
});
