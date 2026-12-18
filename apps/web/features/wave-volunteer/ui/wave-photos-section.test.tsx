import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ empty: false }));
vi.mock("@/features/auth/client/cognito-auth", () => ({ useByUsAuth: () => ({ ready: true, authenticated: false }) }));
vi.mock("@/features/fanpage/ui/use-fanpage-resource", () => ({ useFanpageResource: () => ({ state: { status: "loading" }, retry: vi.fn() }) }));
vi.mock("@/features/media/ui/creator-media-panel", async () => {
  const { useEffect } = await import("react");
  return { CreatorMediaPanel: ({ onEmptyChange }: { onEmptyChange?: (empty: boolean) => void }) => {
    useEffect(() => { onEmptyChange?.(mocks.empty); }, [onEmptyChange]);
    return mocks.empty ? null : <p>gallery</p>;
  } };
});

import { WaveMeetingBody } from "./wave-gallery-state";
import { WavePhotosSection } from "./wave-photos-section";
import { MeetingTabs } from "./wave-meeting-parts";

afterEach(() => { cleanup(); mocks.empty = false; });
const page = () => render(<WaveMeetingBody><MeetingTabs round={1} locale="ko" /><WavePhotosSection locale="ko" label="사진" socialLinks={[]} /></WaveMeetingBody>);

describe("round 1 gallery section", () => {
  it("is drawn with its tab while the gallery has photos", () => {
    const { container } = page();
    expect(container.querySelector("#wave-photos")).not.toBeNull();
    expect(container.querySelector("#wave-photos")?.hasAttribute("hidden")).toBe(false);
    expect(screen.getByRole("button", { name: "사진" })).toBeInTheDocument();
  });
  it("leaves no strip and no tab when the gallery has nothing to show", () => {
    mocks.empty = true;
    const { container } = page();
    expect(container.querySelector("#wave-photos")?.hasAttribute("hidden")).toBe(true);
    expect(screen.queryByRole("button", { name: "사진" })).toBeNull();
    expect(screen.getAllByRole("button").map(button => button.textContent)).toEqual(["정보", "함께하는 사람", "소식", "댓글"]);
  });
});
