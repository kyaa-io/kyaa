import { afterEach, describe, expect, it, vi } from "vitest";
import { buildMemorySampleLogLine, installMemorySampleLog, MEMORY_SAMPLE_EVENT } from "./memory-sample-log";

describe("memory sample log", () => {
  afterEach(() => { vi.useRealTimers(); });

  it("reports megabytes and nothing else", () => {
    const line = buildMemorySampleLogLine({ rss: 3 * 1048576 * 1024, heapUsed: 1536 * 1048576, external: 200 * 1048576, arrayBuffers: 150 * 1048576 }, 1792 * 1048576, 61.4);
    expect(line).toEqual({ event: MEMORY_SAMPLE_EVENT, rssMb: 3072, heapUsedMb: 1536, heapLimitMb: 1792, externalMb: 200, arrayBuffersMb: 150, uptimeSec: 61 });
  });

  it("writes one line per interval, installs once, and stops when asked", () => {
    vi.useFakeTimers();
    const lines: string[] = [];
    const stop = installMemorySampleLog({ write: (line) => lines.push(line), intervalMs: 1000 });
    expect(installMemorySampleLog({ write: (line) => lines.push(line), intervalMs: 1000 })).toBeTypeOf("function");
    vi.advanceTimersByTime(3000);
    expect(lines).toHaveLength(3);
    expect(JSON.parse(lines[0] as string).event).toBe(MEMORY_SAMPLE_EVENT);
    stop();
    vi.advanceTimersByTime(3000);
    expect(lines).toHaveLength(3);
  });

  it("keeps running when the writer throws", () => {
    vi.useFakeTimers();
    const write = vi.fn(() => { throw new Error("closed"); });
    const stop = installMemorySampleLog({ write, intervalMs: 1000 });
    expect(() => vi.advanceTimersByTime(2000)).not.toThrow();
    expect(write).toHaveBeenCalledTimes(2);
    stop();
  });
});
