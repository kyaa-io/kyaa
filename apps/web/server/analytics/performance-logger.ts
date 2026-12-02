import "server-only";
import { performanceMetricSchema, type PerformanceMetric } from "@/features/analytics/domain/performance-metric";
import { z } from "zod";

export const homeQueryLabels = ["celebrities", "homeBanners", "homeSlots", "elinaRaffles", "homeNotices", "homeGallery", "homeShorts", "homeFanSeed"] as const;
const homeQueryMetricSchema = z.object({
  name: z.enum(homeQueryLabels),
  durationMs: z.number().finite().min(0).max(3_600_000),
  outcome: z.enum(["success", "error"]),
}).strict();
export type HomeQueryMetric = z.infer<typeof homeQueryMetricSchema>;

export function logWebVital(metric: PerformanceMetric): void {
  try {
    const value = performanceMetricSchema.parse(metric);
    console.info(JSON.stringify({ event: "web_vital", ...value }));
  } catch { /* Logging is best effort, with no raw inputs or errors. */ }
}

export function logHomeQuery(metric: HomeQueryMetric): void {
  try {
    const value = homeQueryMetricSchema.parse(metric);
    console.info(JSON.stringify({ event: "home_query", ...value }));
  } catch { /* Logging must preserve the query result. */ }
}

/** One real read behind a shared public cache (server/cache/short-shared-cache.ts): under a crowd these, not the home renders, are the database load. */
export function logPublicRead(cache: string, key: string, durationMs: number, outcome: "success" | "error"): void {
  console.info(JSON.stringify({ event: "public_read", cache, key, durationMs: Math.round(durationMs), outcome }));
}
