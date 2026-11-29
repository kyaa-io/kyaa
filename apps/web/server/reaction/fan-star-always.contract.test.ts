import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

// STAR-ALWAYS-1129 (user 2026-11-29): whoever becomes a fan has the star. Behaviour is tested in supabase/tests/fan_star_always.sql.
const directory = resolve(process.cwd(), "../../supabase/migrations");
const START = "20270117200000_fan_star_always.sql";
const migrations = readdirSync(directory).filter((name) => name.endsWith(".sql")).sort()
  .map((name) => ({ name, sql: readFileSync(resolve(directory, name), "utf8").replace(/--[^\n]*/g, "") }));
const everything = migrations.map((migration) => migration.sql).join("\n");

/** The tables whose new row makes somebody a fan of a creator. */
const FAN_ENTRY_TABLES = ["fan_passports", "live_reservations", "group_memberships", "fan_profile_public_fields"];

describe("a fan always has the star", () => {
  it.each(FAN_ENTRY_TABLES)("%s keeps its star trigger", (table) => {
    const statements = [...everything.matchAll(new RegExp(
      `(create trigger|drop trigger(?: if exists)?)\\s+zzzz_fan_star\\b[^;]*?\\bon\\s+public\\.${table}\\b|(disable|enable) trigger zzzz_fan_star`, "gi"))]
      .filter((match) => !match[2]);
    expect(statements.at(-1)?.[1]?.toLowerCase()).toBe("create trigger");
  });

  it("makes the star through the same function as the button", () => {
    const latest = [...everything.matchAll(/create (?:or replace )?function public\.ensure_fan_star\([\s\S]*?end \$\$;/g)].at(-1)?.[0];
    expect(latest).toContain("public.react_to_creator(");
    expect(latest).toContain("exception when others");
  });

  // A new follow, favorite or membership table is a new way to become a fan until someone decides otherwise.
  it("fails when a later migration adds a way to become a fan without deciding about the star", () => {
    const decidedWithoutStar: readonly string[] = [];
    const added = migrations.filter((migration) => migration.name > START).flatMap((migration) =>
      [...migration.sql.matchAll(/create table (?:if not exists )?public\.([a-z0-9_]*(?:follow|favou?rite|oshi|bias|fan_pick|fan_join|membership)[a-z0-9_]*)/gi)]
        .map((match) => match[1]!));
    const undecided = added.filter((table) => !FAN_ENTRY_TABLES.includes(table) && !decidedWithoutStar.includes(table));
    expect(undecided, "give the table a zzzz_fan_star trigger (add it to FAN_ENTRY_TABLES) or list it in decidedWithoutStar with a reason").toEqual([]);
  });

  const FILTERED = ["reward_fan_ticket_activity_event", "fan_ticket_activity_sources_v1", "capture_telegram_activity",
    "project_committed_product_event_v1", "list_admin_event_participants", "read_public_past_event_stats"];

  it("keeps backfilled stars out of ticket rewards, operator alerts, product events and like-event lists", () => {
    const migration = migrations.find((item) => item.name === START)!.sql;
    for (const target of FILTERED.filter((name) => name !== "read_public_past_event_stats")) expect(migration).toContain(`'public.${target}(`);
    for (const target of FILTERED) {
      // A later full redefinition would silently drop the filter that was patched in.
      const redefinitions = migrations.filter((item) => item.name > START)
        .filter((item) => new RegExp(`create (?:or replace )?function public\\.${target}\\(`, "i").test(item.sql));
      for (const item of redefinitions) expect(item.sql, `${item.name} redefines ${target} without backfilled_at`).toContain("backfilled_at");
    }
  });

  // The past-event count is made by an earlier-numbered file that may reach a database after START does (production).
  it("never ships the past-event count without its backfill filter", () => {
    if (!migrations.some((item) => /create (?:or replace )?function public\.read_public_past_event_stats\(/i.test(item.sql))) return;
    expect(migrations.some((item) => item.name > START && item.sql.includes("'public.read_public_past_event_stats()'")
      && item.sql.includes("backfilled_at is null"))).toBe(true);
  });
});
