import { afterEach, describe, expect, it, vi } from "vitest";
import { renderResultImage } from "./save-result-image";

function fakeCanvas() {
  const gradient = { addColorStop: vi.fn() };
  const fills: unknown[] = [];
  const ctx = {
    textAlign: "", textBaseline: "", font: "", fillStyle: "" as unknown,
    fillRect: vi.fn(() => fills.push(ctx.fillStyle)),
    fillText: vi.fn(() => fills.push(ctx.fillStyle)),
    drawImage: vi.fn(), save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(),
    measureText: (value: string) => ({ width: value.length * 20 }),
    createLinearGradient: vi.fn(() => gradient),
  };
  const canvas = { width: 0, height: 0, getContext: () => ctx, toBlob: (done: (blob: Blob) => void) => done(new Blob(["x"])) };
  return { ctx, canvas, gradient, fills };
}

describe("renderResultImage 잉크 그라데이션(K-09864c)", () => {
  afterEach(() => vi.restoreAllMocks());

  async function draw(ink: boolean) {
    const fake = fakeCanvas();
    const create = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => (tag === "canvas" ? (fake.canvas as unknown as HTMLCanvasElement) : create(tag)));
    vi.stubGlobal("Image", class { src = ""; naturalWidth = 176; naturalHeight = 176; decode = async () => {}; });
    await renderResultImage("86 · 좋은 날", "한 줄", "/art.jpg", false, false, undefined, ink);
    return fake;
  }

  it("ink: 높이 60% 에서 투명, 70% 부터 잉크색으로 칠하고 글자는 흰색이다", async () => {
    const { ctx, gradient, fills } = await draw(true);
    expect(ctx.createLinearGradient).toHaveBeenCalledWith(0, 1152, 0, 1344);
    expect(gradient.addColorStop).toHaveBeenNthCalledWith(1, 0, "rgb(28 28 28 / 0)");
    expect(gradient.addColorStop).toHaveBeenNthCalledWith(2, 1, "rgb(28 28 28)");
    expect(ctx.fillRect).toHaveBeenCalledWith(0, 1152, 1080, 768);
    expect(fills.slice(-1)[0]).toBe("#fff");
    const titleY = (ctx.fillText.mock.calls as unknown as [string, number, number][]).find(([text]) => text.startsWith("86"))![2];
    expect(titleY).toBeGreaterThanOrEqual(1344);
  });

  it("ink 가 아니면 그라데이션 없이 기존 모양(잉크 글자)이다", async () => {
    const { ctx, fills } = await draw(false);
    expect(ctx.createLinearGradient).not.toHaveBeenCalled();
    expect(fills.slice(-1)[0]).toBe("#1c1c1c");
  });
});
