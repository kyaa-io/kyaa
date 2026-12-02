// @vitest-environment jsdom
// 실제 부품을 영어 화면으로 그린 뒤 QA 훑기의 한글 탐지기(e2e/qa-sweep/browser.js)를 그대로 돌린다.
// 사용자·크리에이터가 쓴 글은 건너뛰고, 같은 부품에 섞인 고정 문구의 한글은 계속 잡혀야 한다.
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { GroupsReleaseProvider } from "@/features/groups/ui/groups-release";
import { GalleryColumns } from "@/features/home/ui/home-placeholder-blocks";
import { HomeShorts } from "@/features/home/ui/home-shorts";
import type { HomeGalleryPhoto, HomeShort } from "@/features/home/domain/home-gallery";
import { CreatorMediaPanel } from "@/features/media/ui/creator-media-panel";
import type { HomeCreatorRanking, HomeFanRanking } from "@/features/rankings/domain/types";
import { CreatorRows, FanRows } from "@/features/rankings/ui/ranking-rows";
import { FanEntityCard } from "./fan-entity-card";
import { FanPostRow } from "./fan-post-row";

vi.mock("@/features/group-social/profile-modal", () => ({ ProfileModal: () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/elina", useSearchParams: () => new URLSearchParams("locale=en"), useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/features/auth/client/auth-fallback", () => ({ usePrivy: () => ({ ready: true, authenticated: false }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ready: true, generation: 0 }) }));
vi.mock("@/features/fanpage/ui/use-news-source", () => ({ useNewsSource: (url: string | null) => ({
  state: { status: "ready", nextCursor: null, moreLoading: false, moreError: false, data: url?.includes("/youtube") ? [{ id: "yt", kind: "videos", title: "예시 영상 제목", image: "/youtube.jpg", asset: null, href: "https://www.youtube.com/watch?v=abcdefghijk", date: "2026-09-27T00:00:00Z" }] : [] },
  retry: vi.fn(), loadMore: vi.fn(),
}) }));

type Leak = { summary: string };
const detector = () => (window as unknown as { __qaSweep: { hangulLeaks(): Leak[] } }).__qaSweep.hangulLeaks().map((f) => f.summary);
const original = { rect: Element.prototype.getBoundingClientRect, visible: Object.getOwnPropertyDescriptor(Element.prototype, "checkVisibility") };

beforeAll(() => {
  // jsdom 은 배치를 하지 않으므로 모든 요소를 보이는 것으로 둔다. 탐지기 코드는 파일 그대로 읽는다.
  Element.prototype.getBoundingClientRect = () => ({ x: 0, y: 0, top: 0, left: 0, right: 100, bottom: 20, width: 100, height: 20, toJSON() {} }) as DOMRect;
  Object.defineProperty(Element.prototype, "checkVisibility", { configurable: true, value: () => true });
  new Function(readFileSync(path.resolve(__dirname, "../../e2e/qa-sweep/browser.js"), "utf8"))();
});
afterAll(() => {
  Element.prototype.getBoundingClientRect = original.rect;
  if (original.visible) Object.defineProperty(Element.prototype, "checkVisibility", original.visible);
  else delete (Element.prototype as unknown as Record<string, unknown>).checkVisibility;
});
afterEach(cleanup);

/** 표식을 모두 떼면 같은 화면에서 탐지기가 무엇을 보는지 — 시험이 빈 화면을 통과시키지 않는다는 확인. */
const withoutMarks = () => {
  for (const name of ["data-source-text", "data-source-part", "data-user-content", "data-original-content"]) {
    document.querySelectorAll(`[${name}]`).forEach((el) => el.removeAttribute(name));
  }
  return detector();
};

const photo = (id: string, source: HomeGalleryPhoto["source"], alt: string): HomeGalleryPhoto => ({ id, source, alt, image: { url: `https://images.example/${id}.jpg`, width: 400, height: 500 } });
const rankingHead = { state: "ready" as const, day: "2026-12-02", computedAt: "2026-12-02T00:00:00Z", fetchedAt: "2026-12-02T00:01:00Z", comparable: false, weekGainDays: 7 };
const fans: HomeFanRanking = { ...rankingHead, metric: "points", me: null, rows: [{ rank: 1, score: 5, points: 5, hearts: 0, nickname: "예시팬", characterId: "star-pink", tier: null, isMe: false, delta: null, favorite: null, weekGain: null, dayGain: null }] };
const creators: HomeCreatorRanking = { ...rankingHead, metric: "likes", rows: [{ rank: 1, slug: "elina", name: "예시크리에이터", imageUrl: null, score: 5, likes: 5, fans: 1, hearts: 0, challenge: false, delta: null, weekGain: null, dayGain: null }] };

describe("영어 화면의 사용자 작성 내용", () => {
  it("글 행: 제목·작성자·모임 이름은 건너뛴다", () => {
    render(<FanPostRow href="/p" locale="en" title="예시 글 제목" author="예시닉네임" source={{ label: "예시 모임", href: "/g" }} />);
    expect(detector()).toEqual([]);
    expect(withoutMarks()).toHaveLength(3);
  });
  it("글 행: 대신 글과 작성자 칸의 화면 문구는 계속 잡는다", () => {
    render(<FanPostRow href="/p" locale="en" title="글 보기" titleIsUiCopy author="예시닉네임 · 아티스트" authorSource="예시닉네임" />);
    expect(detector()).toEqual([
      expect.stringContaining("글 보기"),
      expect.stringContaining("예시닉네임 · 아티스트"),
    ]);
  });
  it("글 행: 작성자 칸에 번역된 화면 문구가 섞이면 이름만 건너뛴다", () => {
    render(<FanPostRow href="/p" locale="en" title="Title" author="예시닉네임 · Artist" authorSource="예시닉네임" />);
    expect(detector()).toEqual([]);
  });
  it("모임 칸 이름은 건너뛴다", () => {
    render(<FanEntityCard href="/g" size="tile" image={{ src: null }} name="예시 모임 이름" kind="hobby" locale="en" />);
    expect(detector()).toEqual([]);
    // 사진 없는 칸의 두 글자(이름에서 만든 글)도 원문 — 촬영 가드는 aria-hidden 글까지 읽는다.
    expect(document.querySelector('[data-tile-media="initials"] [aria-hidden="true"]')).toHaveAttribute("data-source-text");
    expect(withoutMarks()).toHaveLength(1);
  });
  it("랭킹 행: 닉네임과 '#1 닉네임' 이름표는 건너뛴다", () => {
    render(<><FanRows locale="en" ranking={fans} metric="points" scope="a" /><CreatorRows locale="en" ranking={creators} metric="likes" scope="b" /></>);
    expect(document.querySelector('[aria-label="#1 예시팬"]')).not.toBeNull();
    expect(detector()).toEqual([]);
    expect(withoutMarks().join("\n")).toMatch(/#1 예시팬[\s\S]*#1 예시크리에이터|#1 예시크리에이터[\s\S]*#1 예시팬/);
  });
  it.each(["rail", "grid"] as const)("쇼츠 카드(%s)의 영상 제목 이름표는 건너뛴다", (layout) => {
    const item = { id: "s", platform: "youtube", videoId: "abcdefghijk", title: "예시 쇼츠 제목", href: "https://www.youtube.com/watch?v=abcdefghijk", creator: { slug: "a", name: "A" } } as HomeShort;
    render(<HomeShorts items={[item]} locale="en" layout={layout} />);
    expect(detector()).toEqual([]);
    expect(withoutMarks().join("\n")).toContain("예시 쇼츠 제목");
  });
  it("갤러리 사진: 공식 게시물의 대체 글만 건너뛰고, 고정 대체 글과 CMS 번역은 잡는다", () => {
    render(<GalleryColumns layout="mobile" columns={[[
      photo("a", "official_sns", "예시 게시물 사진 설명"),
      photo("b", "fan_post", "팬 게시물 사진"),
      photo("c", "group_post", "팬페이지 게시물 사진"),
      photo("d", "cms_upload", "번역이 빠진 대체 글"),
    ]]} />);
    expect(detector()).toEqual([
      expect.stringContaining("팬 게시물 사진"),
      expect.stringContaining("팬페이지 게시물 사진"),
      expect.stringContaining("번역이 빠진 대체 글"),
    ]);
  });
  it("갤러리 사진을 붙잡아 둔 자리(hold)도 같은 규칙이다", () => {
    render(<GalleryColumns layout="mobile" hold columns={[[photo("a", "official_sns", "예시 게시물 사진 설명"), photo("b", "fan_post", "팬 게시물 사진")]]} />);
    expect(detector()).toEqual([expect.stringContaining("팬 게시물 사진")]);
  });
  it.each([
    ["팬페이지 홈 갤러리", true, true],
    ["미디어 탭(썸네일만)", false, false],
    ["모임 출시 후 미디어 모음", true, false],
  ] as const)("%s: 'Play · 영상 제목' 이름표는 건너뛴다", (_name, release, preview) => {
    render(<GroupsReleaseProvider enabled={release}><CreatorMediaPanel slug="elina" locale="en" preview={preview} socialLinks={[{ platform: "youtube", url: "https://www.youtube.com/@elina" }]} /></GroupsReleaseProvider>);
    expect(document.querySelector('[aria-label="Play · 예시 영상 제목"]')).not.toBeNull();
    expect(detector()).toEqual([]);
    expect(withoutMarks().join("\n")).toContain("Play · 예시 영상 제목");
  });
  it("'Play' 자리가 번역되지 않으면 표식이 있어도 잡는다", () => {
    render(<GroupsReleaseProvider enabled><CreatorMediaPanel slug="elina" locale="en" preview socialLinks={[{ platform: "youtube", url: "https://www.youtube.com/@elina" }]} /></GroupsReleaseProvider>);
    const play = document.querySelector('[aria-label="Play · 예시 영상 제목"]')!;
    play.setAttribute("aria-label", "재생 · 예시 영상 제목");
    expect(detector()).toEqual([expect.stringContaining("재생 · 예시 영상 제목")]);
  });
});
