// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";

import { formatMileage } from "@/i18n/format-mileage";
import { APP_LOCALES, type AppLocale } from "@/i18n/locales";
import { MileageDisplayProvider } from "@/i18n/mileage-display";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/benefits", useSearchParams: () => new URLSearchParams() }));
import { StanWallet } from "./stan-wallet";
import { WalletBalances, WalletCard } from "./wallet-card";
import { EarnBadge } from "@/features/dukjil/ui/earn-badge";
import { ProofReward } from "@/features/passport-proofs/ui/proofs-tab";
import { AdRewardBadge } from "@/features/home/ui/ad-reward";

afterEach(cleanup);

// 대표 11/29 195363: "마일리지 아이콘을 넣을 거면, 숫자 100만" — 동전 그림이 있는 칸은 숫자 뒤에 단위 글자를 한 번 더 보이지 않는다.
// 화면에 보이는 글자만 본다. 화면 읽기용(srOnly) 단위와 aria-label 은 남아야 한다.
function seen(node: Element): string {
  const copy = node.cloneNode(true) as Element;
  copy.querySelectorAll('[class*="srOnly"]').forEach((hidden) => hidden.remove());
  return copy.textContent ?? "";
}

function unitBesideIcon(root: Element, locale: AppLocale): string[] {
  const units = [...new Set([1, 2, 5, 100, 1243].map((value) => formatMileage(value, locale, "auto", "unit")))];
  const doubled = new RegExp(`\\d\\s*(${units.join("|")})`, "i");
  return [...root.querySelectorAll('img[data-reward-kind="point"], img[src*="mileage-coin"]')]
    .map((coin) => coin.closest("[data-cell], dl > div, li, dd, [data-earn-badge], [data-block=proof-reward]"))
    .flatMap((cell) => cell && doubled.test(seen(cell)) ? [seen(cell)] : []);
}

const links = { hearts: "#" };
const views = (locale: AppLocale) => [
  ["lucky draw, signed out", <StanWallet key="g" locale={locale} part="tickets" state={{ kind: "guest", action: null }} loginHref="/login" stamps="locked" hearts="locked" links={links} />],
  ["lucky draw, member", <StanWallet key="m" locale={locale} part="tickets" state={{ kind: "ready", points: 1243, tickets: 4, pointCost: 100 }} stamps={4} hearts={0} links={links} />],
  ["wallet balances", <WalletBalances key="b" locale={locale} points={1243} tickets={4} />],
  ["MY wallet card", <WalletCard key="c" locale={locale} title="MY" href="/benefits" hearts={0} state={{ kind: "ready", points: 1243, tickets: 4, pointCost: 100 }} />],
  // 대표 11/29 R2: the same rule for the earn pill (every variant) and the proof reward line.
  ["earn pill", <EarnBadge key="e1" variant="inline" locale={locale} points={20} />],
  ["earn pill, large amount", <EarnBadge key="e2" variant="inline" locale={locale} points={1200} />],
  ["earn pill, today", <EarnBadge key="e3" variant="inline" locale={locale} points={20} today />],
  ["earn pill, list slot", <EarnBadge key="e4" variant="inline" locale={locale} points={20} slot />],
  ["earn pill, small", <EarnBadge key="e5" variant="inline" locale={locale} points={20} size="sm" />],
  ["earn pill, corner", <EarnBadge key="e6" variant="corner" locale={locale} points={20} />],
  ["earn balance", <EarnBadge key="e7" variant="balance" locale={locale} points={1243} />],
  ["ad reward, before claiming", <AdRewardBadge key="a1" locale={locale} mark={{ kind: "points", points: 20 }} />],
  ["ad reward, received", <AdRewardBadge key="a2" locale={locale} mark={{ kind: "received", points: 20 }} />],
  ["proof reward", <ProofReward key="p" locale={locale} slug="mina" points={173} summary={null} />],
] as const;

it("the detector catches a coin followed by '100 마일리지' and allows the number alone with a spoken unit", () => {
  const { container } = render(<dl><div><img data-reward-kind="point" alt="" /><span>100 마일리지</span></div></dl>);
  expect(unitBesideIcon(container, "ko")).toHaveLength(1);
  cleanup();
  const fixed = render(<dl><div><img data-reward-kind="point" alt="" /><span>마일리지 100</span><span className="srOnly">마일리지</span></div></dl>);
  expect(unitBesideIcon(fixed.container, "ko")).toEqual([]);
});

it.each(APP_LOCALES.flatMap((locale) => [false, true].map((coinAfter) => [locale, coinAfter] as const)))("a mileage coin shows the number only (%s, MY coin display %s)", (locale, coinAfter) => {
  for (const [name, view] of views(locale)) {
    const { container } = render(<MileageDisplayProvider value={coinAfter}>{view}</MileageDisplayProvider>);
    expect(unitBesideIcon(container, locale), name).toEqual([]);
    cleanup();
  }
});

it("the earn pill keeps the unit in its spoken name only", () => {
  const { container } = render(<EarnBadge variant="inline" locale="ko" points={20} />);
  expect(seen(container)).toBe("+20");
  expect(container.textContent).toContain("+20 마일리지");
});

it("the unit is still read out after the lucky draw's number and balance", () => {
  const { container } = render(<StanWallet locale="ko" part="tickets" state={{ kind: "ready", points: 1243, tickets: 4, pointCost: 100 }} stamps={4} hearts={0} links={links} />);
  const cell = container.querySelector('[data-cell="points"]')!;
  expect([...cell.querySelectorAll('[class*="srOnly"]')].map((node) => node.textContent)).toEqual(["마일리지", "보유 1,243 마일리지"]);
  expect(seen(cell)).toBe("마일리지100사용보유 1,243");
});
