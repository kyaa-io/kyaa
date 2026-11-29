import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { creatorName, replaceCreatorNameDirectory } from "@/features/fanpage/domain/creator-names";
import { loadCreatorNameDirectory, resetCreatorNameDirectoryForTest } from "./creator-name-directory";

describe("loadCreatorNameDirectory", () => {
  beforeEach(() => resetCreatorNameDirectoryForTest());
  afterEach(() => replaceCreatorNameDirectory({}));

  it("reads read_celebrity_display_names, feeds creatorName, and does not read again within a minute", async () => {
    const rpc = vi.fn().mockResolvedValue({ elina: { ja: "エリナ(DB)" } });
    await loadCreatorNameDirectory(rpc);
    await loadCreatorNameDirectory(rpc);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("read_celebrity_display_names", {});
    expect(creatorName("elina", "ja")).toBe("エリナ(DB)");
  });

  it("keeps what it had and still answers when the read fails or returns an unknown shape", async () => {
    await loadCreatorNameDirectory(vi.fn().mockResolvedValue({ elina: { ja: "A" } }));
    resetCreatorNameDirectoryForTest();
    await expect(loadCreatorNameDirectory(vi.fn().mockRejectedValue(new Error("function does not exist")))).resolves.toBeDefined();
    resetCreatorNameDirectoryForTest();
    await loadCreatorNameDirectory(vi.fn().mockResolvedValue({ elina: { en: "x", xx: "y" } }));
    expect(creatorName("elina", "ja")).toBe("A");
  });
});
