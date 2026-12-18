import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it, vi } from "vitest";

vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: false, user: null }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ready: true, ownerId: null, generation: 1 }) }));
vi.mock("./home-notice-participation", () => ({ HomeNoticeParticipation: () => null }));
vi.mock("@/features/dukjil/ui/use-open-earn", () => ({ OpenEarn: () => null }));

import { HomeNoticeDetailScreen } from "./home-notice-pages";
import styles from "./home-notice-pages.module.css";

// 제보 201255: PC에서 공지 대표 그림이 본문 전체 폭(1360)으로 커졌다.
it("keeps a notice picture inside the box that caps its size", () => {
  const body = { type: "doc", content: [{ type: "image", attrs: { src: "/images/notices/notice-jjinfan100.webp", alt: "하트 도장" } }] };
  const notice = { id: "452c15ef-30c8-425f-aa1d-eb172d962e2e", slug: "guide-jjinfan", category: "guide", title: "찐팬 되는 법", publishedAt: "2026-11-11T00:40:00Z", body };
  render(<HomeNoticeDetailScreen locale="ko" notice={notice as never} others={[]} />);
  expect(screen.getByAltText("하트 도장").closest(`.${styles.bodyText}`)).not.toBeNull();
});

it("caps notice pictures at the reading width from 768px without cropping", () => {
  const css = readFileSync(join(__dirname, "home-notice-pages.module.css"), "utf8");
  const wide = css.slice(css.indexOf("@media (min-width: 48rem)"), css.indexOf(".related"));
  expect(wide).toMatch(/\.bodyText img:not\(\[data-shape\], a \*\) \{ width: auto; max-width: min\(100%, var\(--band-read\)\); max-height: 70vh; \}/);
  expect(css).not.toMatch(/21 \/ 9|object-fit: cover/);
});
