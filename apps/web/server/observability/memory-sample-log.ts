import { getHeapStatistics } from "node:v8";

// The web container shares its 4 GB task with postgrest, and a kernel kill (exit 137) leaves no "heap out of memory" line.
// One JSON line a minute (in MB) shows in CloudWatch Logs, per task and for 30 days, how much of the process is V8 heap and how
// much is outside it (buffers, sharp), which Container Insights keeps for one day only.
export const MEMORY_SAMPLE_EVENT = "memory_sample";
export const MEMORY_SAMPLE_INTERVAL_MS = 60_000;

export type MemorySampleLogLine = {
  event: typeof MEMORY_SAMPLE_EVENT;
  rssMb: number;
  heapUsedMb: number;
  heapLimitMb: number;
  externalMb: number;
  arrayBuffersMb: number;
  uptimeSec: number;
};

const mb = (bytes: number) => Math.round(bytes / 1048576);

export function buildMemorySampleLogLine(
  usage: Pick<NodeJS.MemoryUsage, "rss" | "heapUsed" | "external" | "arrayBuffers">,
  heapLimitBytes: number,
  uptimeSec: number,
): MemorySampleLogLine {
  return { event: MEMORY_SAMPLE_EVENT, rssMb: mb(usage.rss), heapUsedMb: mb(usage.heapUsed), heapLimitMb: mb(heapLimitBytes), externalMb: mb(usage.external), arrayBuffersMb: mb(usage.arrayBuffers), uptimeSec: Math.round(uptimeSec) };
}

const INSTALLED = Symbol.for("kyaa.memorySampleLog.installed");

export function installMemorySampleLog(options: { write?: (line: string) => void; intervalMs?: number } = {}): () => void {
  const globals = globalThis as Record<symbol, unknown>;
  if (globals[INSTALLED]) return () => undefined;
  const write = options.write ?? ((line: string) => console.error(line));
  const timer = setInterval(() => {
    try { write(JSON.stringify(buildMemorySampleLogLine(process.memoryUsage(), getHeapStatistics().heap_size_limit, process.uptime()))); }
    catch { /* a broken logger must not change what the server does */ }
  }, options.intervalMs ?? MEMORY_SAMPLE_INTERVAL_MS);
  timer.unref();
  globals[INSTALLED] = true;
  return () => { clearInterval(timer); delete globals[INSTALLED]; };
}
