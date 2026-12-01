import { afterEach, expect, it, vi } from "vitest";
import sharp from "sharp";
vi.mock("server-only", () => ({}));
import { PREVIEW_CACHE_TTL_MS, readContentPreview, resetContentPreviewCacheForTest } from "./preview-image";

afterEach(() => { resetContentPreviewCacheForTest(); vi.useRealTimers(); });

const picture = async (width: number, height: number) => new Blob([new Uint8Array(await sharp({ create: { width, height, channels: 3, background: "#c33" } }).webp().toBuffer())]);
const size = async (blob: Blob) => { const meta = await sharp(Buffer.from(await blob.arrayBuffer())).metadata(); return [meta.width, meta.height]; };

it("keeps 480px on the short side and never enlarges", async () => {
  expect(await size(await readContentPreview("a", () => picture(1200, 1600)))).toEqual([480, 640]);
  expect(await size(await readContentPreview("b", () => picture(1920, 1080)))).toEqual([853, 480]);
  expect(await size(await readContentPreview("c", () => picture(300, 400)))).toEqual([300, 400]);
});

it("reads one original once for readers at the same time and for ten minutes after", async () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  const source = await picture(800, 800);
  const original = vi.fn(async () => source);
  await Promise.all([readContentPreview("a", original), readContentPreview("a", original)]);
  await readContentPreview("a", original);
  expect(original).toHaveBeenCalledTimes(1);
  vi.setSystemTime(Date.now() + PREVIEW_CACHE_TTL_MS + 1);
  await readContentPreview("a", original);
  expect(original).toHaveBeenCalledTimes(2);
});

it("does not remember a failed read, and the next reader is not kept waiting", async () => {
  await expect(readContentPreview("a", async () => { throw new Error("FAN_WEB_NOT_FOUND"); })).rejects.toThrow("FAN_WEB_NOT_FOUND");
  const all = await Promise.all(["b", "c", "d", "e"].map(async path => size(await readContentPreview(path, () => picture(500, 500)))));
  expect(all).toEqual(Array(4).fill([480, 480]));
  expect(await size(await readContentPreview("a", () => picture(500, 500)))).toEqual([480, 480]);
});
