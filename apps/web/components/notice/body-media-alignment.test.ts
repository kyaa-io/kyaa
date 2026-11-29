// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { expect, it, vi } from "vitest";

import { NoticeBody } from "./notice-body";
import { noticeExtensions } from "./tiptap-extensions";

vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: false, user: null }) }));
vi.mock("@/components/byus-session-provider", () => ({ useByUsSession: () => ({ ready: true, ownerId: null, generation: 1 }) }));

// 대표 11/29 195338: 공지의 세로 영상이 가운데(margin:auto)로 밀려 본문 글의 시작선에서 떨어졌다.
// 글 본문 안의 영상·사진은 글과 같은 왼쪽 시작선에서 시작한다. 새 본문 그림 규칙을 만드는 스타일 파일은 여기 목록에 더한다.
const BODY_STYLES = [
  "components/notice/notice-detail.module.css",
  "components/editor/rich-text.module.css",
  "components/feed-video/feed-video.module.css",
  "features/fan-posts/ui/board-detail.module.css",
  "features/home/ui/home-notice-pages.module.css",
  "features/content-safety/ui/content.module.css",
];
const MEDIA_SELECTOR = /(^|[\s>+~(,])(video|img)(?![\w-])|\.(video|videoThumb|youtube|frame|media|photo|photos)(?![\w-])/;

/** The declarations that move a block away from its column's left line. */
function centering(declarations: string): string[] {
  return declarations.split(";").map((item) => item.trim()).filter((item) => {
    const [property = "", value = ""] = item.split(":").map((part) => part.trim().replace(/\s*!important$/, ""));
    const sides = value.split(/\s+/);
    if (property === "margin") return (sides[3] ?? sides[1] ?? sides[0]) === "auto";
    if (property === "margin-inline") return sides[0] === "auto";
    if (property === "margin-left" || property === "margin-inline-start") return value === "auto";
    return /^(justify-self|align-self|place-self)$/.test(property) && value === "center";
  });
}

function offenders(css: string): string[] {
  return [...css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, selectors = "", body = ""]) => {
    // The last compound of each selector is the box the rule moves.
    const media = selectors.split(",").map((selector) => selector.trim()).filter((selector) => MEDIA_SELECTOR.test(selector.split(/\s*[>+~]\s*|\s+/).pop() ?? ""));
    return media.length ? centering(body).map((declaration) => `${media.join(", ")} { ${declaration} }`) : [];
  });
}

it("the detector catches the centred portrait video of 11/29 and passes a left-aligned one", () => {
  expect(offenders(".video { display:block; max-width:100%; max-height:70vh; margin:auto; }")).toEqual([".video { margin:auto }"]);
  expect(offenders(".body img, .video { margin:32px auto; }")).toHaveLength(1);
  expect(offenders(".article video { margin-inline:auto }")).toHaveLength(1);
  expect(offenders(".body img, .video { display:block; width:100%; margin:32px 0; }")).toEqual([]);
  // A centred reading column or a play button on the media is not the media moving.
  expect(offenders(".postDetail { margin-inline:auto } .videoPoster .posterPlay { margin:auto }")).toEqual([]);
});

it.each(BODY_STYLES)("post body media starts at the text's left line: %s", (file) => {
  expect(offenders(readFileSync(join(__dirname, "../..", file), "utf8"))).toEqual([]);
});

it("a portrait notice video or photo keeps its ratio inside the column and 70% of the screen height, so no empty side is left inside its box", () => {
  const css = readFileSync(join(__dirname, "notice-detail.module.css"), "utf8");
  // width:100% with a height cap would centre the picture inside a wider box (object-fit: contain).
  expect(css).toMatch(/\.body \.video, \.body img\[data-shape="portrait"\] \{ width:auto; max-width:100%; max-height:70vh; \}/);
  expect(css).toMatch(/\.body \.video, \.body img\[data-shape="portrait"\] \{ max-width:420px; \}/);
  // The long guide picture (tall) keeps the column's width so its small print stays readable: no rule may cap it.
  expect(css).not.toMatch(/data-shape="tall"/);
});

// 대표 11/29 195338 · R2: 공지 본문의 세로 사진도 세로 영상과 같다. 모양은 그림 크기로 정한다(높이 ≥ 폭×1.25 세로, ≥ 폭×3 긴 안내 그림).
const photo = (width: number | undefined, height: number | undefined) => ({ type: "doc" as const, content: [{ type: "image", attrs: { src: "https://example.com/p.jpg", alt: "사진", width, height } }] });
it.each([
  ["a phone-portrait photo (720×1280)", 720, 1280, "portrait"],
  ["a tall guide picture (800×3200)", 800, 3200, "tall"],
  ["a landscape photo (1280×720)", 1280, 720, null],
  ["a square photo (800×800)", 800, 800, null],
  ["a photo with no recorded size", undefined, undefined, null],
] as const)("the notice body marks %s", (_name, width, height, shape) => {
  const { container } = render(createElement(NoticeBody, { locale: "ko", document: photo(width, height) as never }));
  expect(container.querySelector("img")?.getAttribute("data-shape") ?? null).toBe(shape);
  cleanup();
});

it("the editor's own media markup does not centre it either", () => {
  const node = noticeExtensions[0] as unknown as { config: { renderHTML: (props: unknown) => [string, { style?: string }] } };
  const [tag, attributes] = node.config.renderHTML({ node: { attrs: { src: "/public-assets/cms-assets/home-banners/video/a.mp4", poster: null } } });
  expect(tag).toBe("video");
  expect(centering(attributes.style ?? "")).toEqual([]);
});
