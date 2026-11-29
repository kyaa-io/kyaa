// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import catalog from "@/features/chemi/i18n/locales/ko/chemi.json";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { NewYearEntry } from "./entry";

vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ getAccessToken: async () => "token", login: vi.fn() }),
}));
vi.mock("../fortune/birth-sheet", () => ({
  BirthSheet: ({ open, onSave }: { open: boolean; onSave: (birth: object) => void }) =>
    open ? <button type="button" onClick={() => onSave({ birthDate: "2020-01-01" })}>save-birth</button> : null,
}));

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

it("만 14세 미만 생일은 오류가 아니라 연령 안내로 간다", async () => {
  vi.stubGlobal("fetch", vi.fn(async (url: string) => url.endsWith("/profile/birth")
    ? new Response(JSON.stringify({ error: { code: "CHEMI_UNDER_14" } }), { status: 422 })
    : new Response(JSON.stringify({ birthRequired: true }))));
  render(<ReadingCopyProvider value={catalog}><NewYearEntry catalog={catalog} locale="ko" /></ReadingCopyProvider>);
  fireEvent.click(screen.getByRole("button", { name: catalog.readingUi.seeReading }));
  fireEvent.click(await screen.findByRole("button", { name: catalog.newyear.birth }));
  fireEvent.click(screen.getByRole("button", { name: "save-birth" }));
  expect(await screen.findByText(catalog.readingUi.age)).toBeTruthy();
  expect(screen.queryByText(catalog.readingUi.fortuneFailure)).toBeNull();
});
