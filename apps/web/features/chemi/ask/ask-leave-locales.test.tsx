import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { APP_LOCALES } from "@/i18n/locales";
import { ReadingCopyProvider } from "@/features/chemi/i18n/reading-ui";
import { AskScene } from "./ask-scene";
import { askGo, useAskLocation } from "./location";

/**
 * 쓰던 질문 떠나기 확인(K-7578e3)을 13개 언어로 실제로 그려, 칩 ×로 단계를 바꾼 뒤에도 기록이 한 칸만 늘고
 * 확인 창 문구가 그 언어로 뜨며 '나가기'가 결과로 나가는지 본다. 언어별 관측값은 LOCALE_MEASURE 줄로 출력한다.
 */
vi.mock("@/features/auth/client/cognito-auth", () => ({
  useByUsAuth: () => ({ ready: true, authenticated: true, getAccessToken: async () => "session" }),
}));
vi.mock("@/components/fan-ui/fan-toast", () => ({ showFanToast: vi.fn() }));

const reading = "11111111-1111-4111-8111-111111111111";
const emptyState = { left: 3, shareBonus: { pass: true, exp: true }, reminded: false, pausedUntil: null, threads: [] };

function Host({ locale }: { locale: (typeof APP_LOCALES)[number] }) {
  const at = useAskLocation();
  return at ? <AskScene locale={locale} content="saju" character="changha" readingId={reading} at={at} result={`79 · ${locale}`} /> : <p data-testid="result-screen">result</p>;
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json(emptyState)));
  vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("reduce"), addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("leave confirm in every language", () => {
  for (const locale of APP_LOCALES) {
    it(`${locale}: chip clear keeps one history entry, the confirm speaks the language, leave goes back to the result`, async () => {
      const whole = (await import(`../i18n/locales/${locale}/chemi.json`)).default;
      const catalog = whole.readingUi as Record<string, string>;
      // 앞 언어에서 뒤로 간 기록이 남아 있으면 새 칸이 그 자리를 덮어 길이가 안 늘므로, 새 칸을 쌓아 뒤쪽을 비운다.
      history.pushState(null, "", "/chemi/saju");
      render(<ReadingCopyProvider value={whole}><Host locale={locale} /></ReadingCopyProvider>);
      const start = history.length;
      askGo({ step: "result" });
      const input = await screen.findByLabelText(catalog.askInput);
      fireEvent.change(input, { target: { value: "?" } });
      await waitFor(() => expect(history.length).toBe(start + 2));
      fireEvent.click(screen.getByRole("button", { name: catalog.askResultClear }));
      await waitFor(() => expect(location.search).toContain("ask=topic"));
      const entries = history.length - start;
      expect(entries).toBe(2);
      fireEvent.click(screen.getByRole("button", { name: catalog.back }));
      const title = await screen.findByText(catalog.askLeaveTitle);
      const stay = screen.getByRole("button", { name: catalog.askLeaveStay });
      const go = screen.getByRole("button", { name: catalog.askLeaveGo });
      const stayOnStep = location.search.includes("ask=topic");
      expect(stayOnStep).toBe(true);
      fireEvent.click(go);
      await screen.findByTestId("result-screen");
      expect(location.search).not.toContain("ask=");
      console.log(
        `LOCALE_MEASURE ${locale} title="${title.textContent}" stay="${stay.textContent}" go="${go.textContent}" · 칩×뒤 기록 +${entries - 1}칸(기대 +1) · 확인 뒤 주소 ask=topic 유지 · 나가기 → 결과 화면, 주소에 ask= 없음`,
      );
    }, 30000);
  }
});
