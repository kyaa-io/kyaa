// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { canRunCapsuleMachine } from "./gpu";

vi.mock("detect-gpu", () => ({ getGPUTier: async () => ({ tier: 2 }) }));

/** 브라우저의 규칙: 소프트웨어 렌더링(SwiftShader·llvmpipe 등)은 failIfMajorPerformanceCaveat 를 요청하면 컨텍스트를 주지 않는다. */
function browserWith(renderer: "hardware" | "software") {
  const context = { getExtension: () => null } as unknown as WebGL2RenderingContext;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(((_id: string, options?: WebGLContextAttributes) =>
    renderer === "software" && options?.failIfMajorPerformanceCaveat ? null : context) as HTMLCanvasElement["getContext"]);
}
afterEach(() => vi.restoreAllMocks());

it("keeps the still picture when WebGL is only drawn in software, which froze the page past the 20s request deadline", async () => {
  browserWith("software");
  await expect(canRunCapsuleMachine()).resolves.toBe(false);
});

it("runs the 3D scene on a hardware GPU", async () => {
  browserWith("hardware");
  await expect(canRunCapsuleMachine()).resolves.toBe(true);
});
