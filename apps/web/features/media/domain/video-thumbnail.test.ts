import { expect, it } from "vitest";
import { isShortformVideoUrl } from "./video-thumbnail";

it.each([
  ["https://www.youtube.com/shorts/abcdefghijk", true],
  ["https://www.tiktok.com/@fixture/video/7696850953064189185", true],
  ["https://www.instagram.com/reel/DeRosgtTOQo/", true],
  ["https://www.instagram.com/p/DfEtowlgX1j/", true],
  ["https://www.youtube.com/watch?v=abcdefghijk", false],
  ["https://youtu.be/abcdefghijk", false],
  ["https://chzzk.naver.com/video/123", false],
  ["https://www.youtube.com.evil.test/shorts/abcdefghijk", false],
])("treats %s as short-form by platform: %s", (href, expected) => {
  expect(isShortformVideoUrl(href)).toBe(expected);
});
