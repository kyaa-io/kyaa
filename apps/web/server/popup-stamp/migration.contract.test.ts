import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const sql = readFileSync(resolve(process.cwd(), "../../supabase/migrations/20270120372000_popup_stamp_tours.sql"), "utf8");

describe("pop-up stamp migration", () => {
  it("creates booth codes when it runs instead of writing them in the public repository", () => {
    const booths = sql.slice(sql.indexOf("insert into public.popup_stamp_booths"), sql.indexOf("insert into public.popup_stamp_prizes"));
    expect(booths).not.toMatch(/'[A-HJ-NP-Z2-9]{4}'/);
    expect(sql).toContain("default public.popup_stamp_new_code()");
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
