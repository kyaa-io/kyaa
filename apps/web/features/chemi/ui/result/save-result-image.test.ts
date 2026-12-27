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

  async function draw(ink: boolean, dateLine?: string, size = [176, 176]) {
    const fake = fakeCanvas();
    const create = document.createElement.bind(document);
    vi.spyOn(document, "createElement").mockImplementation((tag: string) => (tag === "canvas" ? (fake.canvas as unknown as HTMLCanvasElement) : create(tag)));
    vi.stubGlobal("Image", class { src = ""; naturalWidth = size[0]; naturalHeight = size[1]; decode = async () => {}; });
    await renderResultImage("86 · 좋은 날", "한 줄", "/art.jpg", false, false, undefined, ink, dateLine);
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

  it("사진을 원본의 1.25배보다 크게 늘리지 않는다(720 정사각은 900 칸을 채우고, 크면 900 칸에 맞춰 줄인다)", async () => {
    const small = await draw(true, undefined, [176, 176]);
    expect(small.ctx.drawImage.mock.calls[0]).toEqual([expect.anything(), -110, -110, 220, 220]);
    const crop = await draw(true, undefined, [720, 720]);
    expect(crop.ctx.drawImage.mock.calls[0]).toEqual([expect.anything(), -450, -450, 900, 900]);
    const wide = await draw(true, undefined, [1080, 720]);
    expect(wide.ctx.drawImage.mock.calls[0]).toEqual([expect.anything(), -450, -300, 900, 600]);
    const square = await draw(true, undefined, [1080, 1080]);
    expect(square.ctx.drawImage.mock.calls[0]).toEqual([expect.anything(), -450, -450, 900, 900]);
  });

  it("날짜 줄: 잉크 위 맨 아래 왼쪽에 흰 글자로 쓰고 로고와 겹치지 않는다", async () => {
    const { ctx, fills } = await draw(true, "2026년 11월 19일 (목)");
    const call = (ctx.fillText.mock.calls as unknown as [string, number, number, number][]).find(([text]) => text.startsWith("2026년"))!;
    expect(call[1]).toBe(90);
    expect(call[3]).toBeLessThanOrEqual(730);
    expect(call[2]).toBeGreaterThanOrEqual(1740);
    expect(fills.slice(-1)[0]).toBe("#fff");
    expect(ctx.textAlign).toBe("left");
  });

  it("날짜 줄이 길면 36px→24px 로 줄여 폭 730 안에 그리고, 짧으면 36px 그대로 그린다", async () => {
    // 글자 하나가 글자 크기의 0.5배인 대역. 날짜 줄을 그리는 font 만 따로 모은다.
    async function sizeFor(dateLine: string) {
      const fake = fakeCanvas();
      const dateFonts: number[] = [];
      fake.ctx.measureText = (value: string) => {
        const size = Number(/(\d+)px/.exec(fake.ctx.font)?.[1] ?? 40);
        if (value === dateLine) dateFonts.push(size);
        return { width: value.length * size * 0.5 };
      };
      const create = document.createElement.bind(document);
      vi.spyOn(document, "createElement").mockImplementation((tag: string) => (tag === "canvas" ? (fake.canvas as unknown as HTMLCanvasElement) : create(tag)));
      vi.stubGlobal("Image", class { src = ""; naturalWidth = 720; naturalHeight = 720; decode = async () => {}; });
      await renderResultImage("86 · 좋은 날", "한 줄", "/art.jpg", false, false, undefined, true, dateLine);
      const call = (fake.ctx.fillText.mock.calls as unknown as [string, number, number, number][]).find(([text]) => text === dateLine)!;
      return { drawnFont: fake.ctx.font, tried: dateFonts, maxWidth: call[3] };
    }
    // 20자 → 36px 에서 360px: 그대로
    expect((await sizeFor("가".repeat(20))).drawnFont).toBe("36px system-ui");
    // 44자 → 36px 792px, 34px 748px, 32px 704px: 32px 에서 멈춘다
    const long = await sizeFor("가".repeat(44));
    expect(long.drawnFont).toBe("32px system-ui");
    expect(long.tried).toEqual([36, 34, 32]);
    expect(long.maxWidth).toBe(730);
    // 아무리 길어도 24px 아래로는 내려가지 않는다
    const huge = await sizeFor("가".repeat(200));
    expect(huge.drawnFont).toBe("24px system-ui");
  });

  it("날짜 줄이 없으면 아무것도 더 쓰지 않는다", async () => {
    const { ctx } = await draw(true);
    expect((ctx.fillText.mock.calls as unknown as [string][]).some(([text]) => /\d{4}/.test(text))).toBe(false);
  });
});
