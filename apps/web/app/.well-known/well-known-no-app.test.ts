import { describe, expect, it } from "vitest";
import { GET as appleAssociation } from "./apple-app-site-association/route";
import { GET as androidAssetLinks } from "./assetlinks.json/route";

describe("well-known app association files", () => {
  it("tell an old iOS app that kyaa.io has no universal-link paths", async () => {
    const response = appleAssociation();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(await response.json()).toEqual({ applinks: { details: [] } });
  });
  it("lists no Android app for kyaa.io", async () => {
    const response = androidAssetLinks();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
  });
});
