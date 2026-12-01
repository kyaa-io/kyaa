// The server-read home fan list against the real SQL: blocked fans (either direction) are not in it. Run by
// supabase/tests/home_fan_seed_blocks.sh, which seeds the fans on a disposable database and sets HOME_SEED_DB=1.
import { spawn } from "node:child_process";
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { readHomeFanSeed } from "./home-fan-seed";

const literal = (value: unknown) => value === null || value === undefined ? "null" : typeof value === "number" || typeof value === "boolean" ? String(value)
  : Array.isArray(value) ? `array[${value.map((item) => `'${String(item).replaceAll("'", "''")}'`).join(",")}]::text[]` : `'${String(value).replaceAll("'", "''")}'`;
function call(name: string, args: Record<string, unknown>): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const child = spawn("psql", ["-X", "-qAt", "-v", "ON_ERROR_STOP=1"], { stdio: ["pipe", "pipe", "pipe"], env: process.env });
    let out = "", err = "";
    child.stdout.on("data", (chunk) => { out += chunk; });
    child.stderr.on("data", (chunk) => { err += chunk; });
    child.on("close", (code) => {
      if (code !== 0) { reject(new Error(err.trim())); return; }
      try { resolve(out.trim() ? JSON.parse(out.trim()) : null); } catch { reject(new Error(out)); }
    });
    child.stdin.end(`set standard_conforming_strings=on; set role service_role;\nselect public.${name}(${Object.entries(args).map(([key, value]) => `${key} => ${literal(value)}`).join(",")});\n`);
  });
}

type Body = { rows: { nickname: string; isMe: boolean; rank: number }[]; me: { rank: number } | null };
const id = (n: number) => `fa5eed00-0000-4000-8000-00000000000${n}`;

describe.skipIf(!process.env.HOME_SEED_DB)("the server-read home fan list against the real database", () => {
  const read = async (member: number, locale: "ko" | "en" = "ko") => {
    const seed = await readHomeFanSeed({
      rankings: { rpc: call, resolveCreatorId: async () => null, profileRefSecret: "db-test-secret" },
      authorize: async () => ({ appUserId: id(member), ownerId: `did:privy:seed-${member}` }),
    }, locale, "Bearer db-test");
    expect(seed).not.toBeNull();
    return { seed: seed!, body: seed!.body as Body, names: (seed!.body as Body).rows.map((row) => row.nickname) };
  };

  it("leaves out a fan the member blocked and a fan who blocked the member, and keeps the member's own row", async () => {
    // seed.sh: 1 blocked 2; 3 blocked 1. Stamps: fan2 > fan3 > fan4 > fan1.
    const viewer = await read(1);
    expect(viewer.names).toEqual(["seed-fan-4", "seed-fan-1"]);
    expect(viewer.body.rows.map((row) => [row.rank, row.isMe])).toEqual([[1, false], [2, true]]);
    expect(viewer.body.me?.rank).toBe(2);
    expect(viewer.seed.owner).toBe("did:privy:seed-1");
    const bystander = await read(4, "en");
    expect(bystander.names).toEqual(["seed-fan-2", "seed-fan-3", "seed-fan-4", "seed-fan-1"]);
    expect((await read(2)).names).toEqual(["seed-fan-2", "seed-fan-3", "seed-fan-4"]);
    expect(JSON.stringify(viewer.body)).not.toMatch(/seed-fan-[23]|fa5eed00/);
  });
});
