import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(resolve(process.cwd(), "../../supabase/migrations/20270120372000_popup_stamp_tours.sql"), "utf8");

describe("pop-up stamp migration", () => {
  // The FLENO tour's codes are fixed to the printed posters (user 12/23 18:3x); later tours keep the generated default.
  it("keeps the code generator for later tours and only uses codes the check accepts", () => {
    expect(sql).toContain("default public.popup_stamp_new_code()");
    const booths = sql.slice(sql.indexOf("insert into public.popup_stamp_booths"), sql.indexOf("insert into public.popup_stamp_prizes"));
    const codes = [...booths.matchAll(/, '([A-Z0-9]{4})'\)/g)].map(match => match[1]);
    expect(new Set(codes).size).toBe(codes.length);
    for (const code of codes) expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}$/);
  });
  it("lets only the server role call the functions", () => {
    expect(sql).toMatch(/role_name = 'service_role' and function_name <> 'public.popup_stamp_new_code\(\)'/);
    expect(sql).not.toMatch(/grant [^;]* to (anon|authenticated)/i);
  });
  it("never puts booth codes in the public state", () => {
    const state = sql.slice(sql.indexOf("create function public.popup_stamp_state"), sql.indexOf("create function public.popup_stamp_check_in"));
    expect(state).not.toMatch(/b\.code/);
  });
});

describe("pop-up stamp alert nickname migration", () => {
  const sql = readFileSync(resolve(process.cwd(), "../../supabase/migrations/20270120393100_popup_stamp_alert_full_nickname.sql"), "utf8");
  it("queues the whole nickname and no longer masks it", () => {
    expect(sql).toContain("select coalesce(nullif(btrim(p.nickname), ''), '?') into who");
    expect(sql).not.toContain("'***'");
    expect(sql).not.toContain("?***");
  });
  it("replaces the check-in function in place so its grants stay", () => {
    expect(sql).toContain("create or replace function public.popup_stamp_check_in(p_user uuid, p_slug text, p_code text, p_method text)");
    expect(sql).not.toMatch(/\bgrant\b/i);
  });
});

describe("pop-up stamp alert email migration", () => {
  const sql = readFileSync(resolve(process.cwd(), "../../supabase/migrations/20270120411000_popup_stamp_alert_email.sql"), "utf8");
  it("queues the whole verified email, with the nickname in brackets only when there is one", () => {
    expect(sql).toContain("coalesce(nullif(btrim(u.verified_email), ''), left(u.id::text, 8))");
    expect(sql).toContain("coalesce(' (' || nullif(btrim(p.nickname), '') || ')', '')");
    expect(sql).toContain("from public.app_users u left join public.user_profiles p on p.app_user_id = u.id where u.id = p_user");
    expect(sql).not.toContain("'***'");
  });
  it("replaces the check-in function in place so its grants stay", () => {
    expect(sql).toContain("create or replace function public.popup_stamp_check_in(p_user uuid, p_slug text, p_code text, p_method text)");
    expect(sql).not.toMatch(/\bgrant\b/i);
  });
});
