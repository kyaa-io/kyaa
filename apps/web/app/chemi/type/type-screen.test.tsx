import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import enPack from "@/features/chemi/i18n/locales/en/personality.json";
import koPack from "@/features/chemi/i18n/locales/ko/personality.json";
import type { PersonalityCopy } from "@/features/chemi/personality/copy";

const auth = { ready: true, authenticated: true, user: { id: "u" }, getAccessToken: async () => "t" };
let resource: { status: string; data?: unknown; kind?: string } = { status: "loading" };
let search = "";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search) }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => auth }));
vi.mock("@/components/fan-ui/use-owned-fan-resource", () => ({ useOwnedFanResource: () => ({ state: resource, retry: () => {} }) }));
vi.mock("@/components/login-href", () => ({ fanLoginHref: (_locale: string, to: string) => `/login?returnTo=${encodeURIComponent(to)}` }));

import { TypeScreen } from "./type-screen";

const copyOf = (pack: typeof koPack | typeof enPack) => ({ ui: pack.ui, quiz: pack.quiz, match: pack.match }) as unknown as PersonalityCopy;
const profile = (birth: object | null) => ({ status: "ready", data: { birth, consent: null, partners: [], partnerLimit: 10 } });

beforeEach(() => { search = ""; auth.authenticated = true; resource = { status: "loading" }; });
afterEach(cleanup);

describe("TypeScreen", () => {
  it("opens the three entries and sends the external test to a new tab with the language page", () => {
    render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    expect(screen.getByRole("button", { name: "내 MBTI 알아요" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "간단 테스트 하기" })).toBeTruthy();
    const link = screen.getByRole("link", { name: "자세한 검사 받아 보기" });
    expect(link.getAttribute("href")).toBe("https://www.16personalities.com/ko");
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toContain("noopener");
  });

  it("makes the direct input the one primary action and shows the three favorites' types on the entry", () => {
    render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    expect(screen.getByRole("button", { name: "내 MBTI 알아요" }).getAttribute("data-fan-action-emphasis")).toBe("primary");
    expect(screen.getByRole("button", { name: "간단 테스트 하기" }).getAttribute("data-fan-action-emphasis")).toBeNull();
    expect(screen.getByRole("link", { name: "자세한 검사 받아 보기" }).getAttribute("data-fan-action-emphasis")).toBeNull();
    expect([...document.querySelectorAll("[class*=roster] li")].map((li) => li.textContent)).toEqual(["창하INTP", "유나INFJ", "엘리나ENFP"]);
  });

  it.each(["", "step=input", "step=quiz", "step=result&type=INTP", "step=pick&type=INTP", "step=match&type=INTP&c=changha", "step=bonus&type=INTP&c=changha"])(
    "puts the one h1 inside the panel with no picture on every step (%s)", (query) => {
      search = query; resource = { status: "error", kind: "network" };
      render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
      const frame = document.querySelector("[data-type-frame]")!;
      expect(frame.querySelector("picture")).toBeNull();
      const heading = screen.getByRole("heading", { level: 1, name: "최애와 MBTI 궁합" });
      expect(heading.parentElement!.className).toContain("panel");
    });

  it("keeps the English screen free of the trademarked name", () => {
    render(<TypeScreen locale="en" copy={copyOf(enPack)} />);
    expect(document.body.textContent).not.toMatch(/MBTI/);
    expect(screen.getByRole("link", { name: "Take the full test" }).getAttribute("href")).toBe("https://www.16personalities.com/free-personality-test");
  });

  it("fills the four letters from a pasted type with a suffix and enables the confirm button", () => {
    search = "step=input";
    render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    const confirm = screen.getByRole("button", { name: "이 유형으로 보기" }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByPlaceholderText("예: INTP"), { target: { value: " intp-a " } });
    expect(confirm.disabled).toBe(false);
    expect(screen.getByRole("button", { name: "I 내향" }).getAttribute("aria-pressed")).toBe("true");
  });

  it("rejects four wrong letters", () => {
    search = "step=input";
    render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    fireEvent.change(screen.getByPlaceholderText("예: INTP"), { target: { value: "XXXX" } });
    expect(screen.getByText("알파벳 네 글자를 확인해 주세요.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "이 유형으로 보기" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("falls back to the entry when a step needs a type that is missing or wrong", () => {
    search = "step=match&type=NOPE&c=changha";
    render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    expect(document.querySelector("[data-type-step]")!.getAttribute("data-type-step")).toBe("entry");
  });

  it("asks the favorite before the match, then shows the five cells with no score", () => {
    search = "step=match&type=ENFP";
    const { unmount } = render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    expect(document.querySelector("[data-type-step]")!.getAttribute("data-type-step")).toBe("pick");
    unmount();
    search = "step=match&type=ENFP&c=changha";
    render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    for (const heading of ["서로 가져오는 것", "대화 모양", "부딪히는 곳", "푸는 법", "일상 장면", "창하의 한마디"]) expect(screen.getByText(heading)).toBeTruthy();
    expect(document.body.textContent).not.toMatch(/%|점수|최악|궁합 점수/);
  });

  it("asks one question at a time with one four-step scale between the two sentences and a n / N counter", () => {
    search = "step=quiz";
    render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    expect(screen.getByText("1 / 8")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: /^[AB] (확실히|조금)$/ })).toHaveLength(4);
    expect(document.querySelectorAll("[role=group] [data-strength]")).toHaveLength(4);
    fireEvent.click(screen.getByRole("button", { name: "A 확실히" }));
    expect(screen.getByText("2 / 8")).toBeTruthy();
  });

  it("draws the 16x16 chart in code with a level name in every cell and highlights the three favorites on the entry", () => {
    render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    const chart = document.querySelector("[data-type-chart]")!;
    expect(chart.getAttribute("aria-label")).toBe("MBTI 유형별 궁합표");
    expect(chart.querySelectorAll("tbody tr")).toHaveLength(16);
    expect(chart.querySelectorAll("tbody td[data-level]")).toHaveLength(256);
    const names = new Set(["서로 채워요", "말이 잘 통해요", "서로 배워요", "맞춰 가요"]);
    for (const cell of chart.querySelectorAll("tbody td[data-level]")) expect(names.has(cell.textContent!)).toBe(true);
    expect([...chart.querySelectorAll("thead th[data-hit]")].map((th) => th.textContent).sort()).toEqual(expect.arrayContaining(["INTP", "INFJ", "ENFP"].map((t) => expect.stringContaining(t))));
    expect(chart.querySelectorAll("thead th[data-hit]")).toHaveLength(3);
    expect(chart.querySelectorAll("tbody td[data-hit]")).toHaveLength(9);
  });

  it("marks only my row against the three favorites on the result, and one cell on the match", () => {
    search = "step=result&type=ESTJ";
    const { unmount } = render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    expect(document.querySelectorAll("tbody td[data-hit]")).toHaveLength(3);
    expect(document.querySelectorAll("tbody th[data-hit]")).toHaveLength(1);
    unmount();
    search = "step=match&type=ESTJ&c=yuna";
    render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
    expect(document.querySelectorAll("tbody td[data-hit]")).toHaveLength(1);
    expect(document.querySelector("tbody td[aria-current]")!.getAttribute("data-level")).toBe("1");
  });

  it("keeps the chart off the centered single-column steps", () => {
    for (const query of ["step=input", "step=quiz", "step=pick&type=INTP", "step=bonus&type=INTP&c=changha"]) {
      search = query; resource = { status: "error", kind: "network" };
      const { unmount } = render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
      expect(document.querySelector("[data-type-chart]"), query).toBeNull();
      expect(document.querySelector("[data-type-layout]")!.getAttribute("data-type-layout")).toBe("center");
      unmount();
    }
  });

  it("runs the short quiz to a result with strengths and a flip for slight letters", () => {
    search = "step=quiz";
    render(<TypeScreen locale="en" copy={copyOf(enPack)} />);
    const pressFor = (label: string) => fireEvent.click(screen.getAllByRole("button", { name: label })[0]);
    // E sure ×2, S slight ×2 (SN: A slight), T sure then F sure → tie → follow-up, J sure ×2
    const clicks = ["A, for sure", "A, a bit", "A, for sure", "B, for sure", "A, for sure", "A, a bit", "B, for sure", "B, for sure"];
    for (const label of clicks) pressFor(label);
    // 8 answered: TF is split (A then B) so one more question is asked for T/F.
    expect(screen.getByText("9 / 9")).toBeTruthy();
  });

  describe("bonus", () => {
    const base = "step=bonus&type=INTP&c=changha";
    it("asks a logged-out member to log in", () => {
      search = base; auth.authenticated = false; resource = { status: "error", kind: "auth" };
      render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
      expect(screen.getByRole("link", { name: "로그인하고 뽑기" }).getAttribute("href")).toContain("/login?returnTo=");
    });
    it("sends a member without a saved birthday to MY birth", () => {
      search = base; resource = profile(null);
      render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
      expect(screen.getByRole("link", { name: "생일 입력하러 가기" }).getAttribute("href")).toBe("/my/birth?locale=ko");
    });
    it("draws four letters from the saved birthday and counts the same letters without percentages", () => {
      search = base;
      resource = profile({ birthDate: "1998-04-20", calendar: "solar", birthTime: null, timePrecision: "unknown", gender: null, birthPlace: null, ageBand: "adult", editableFrom: null });
      render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
      expect(screen.getByText("사주로 뽑은 4글자")).toBeTruthy();
      expect(screen.getByRole("heading", { name: /^4개 중 \d개 같아요$/ })).toBeTruthy();
      expect(screen.getByText("태어난 시간 모름 기준")).toBeTruthy();
      expect(document.body.textContent).not.toMatch(/%|정확도|진짜 성향|맞힌/);
    });
    it("shows the error text when the profile cannot be read", () => {
      search = base; resource = { status: "error", kind: "network" };
      render(<TypeScreen locale="ko" copy={copyOf(koPack)} />);
      expect(screen.getByText("사주 4글자를 불러오지 못했어요.")).toBeTruthy();
    });
  });
});
