import { z } from "zod";

/** The summary the "Design screen lint (DEV)" workflow writes into its check run (output.text). */
export const screenLintSummarySchema = z.object({
  generatedAt: z.string(),
  baseUrl: z.string().optional(),
  total: z.number().int().nonnegative(),
  newCount: z.number().int().nonnegative(),
  byScreen: z.record(z.string(), z.number().int().nonnegative()),
  byRule: z.record(z.string(), z.number().int().nonnegative()),
  failures: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});

export const latestScreenLintSchema = z.object({
  run: z.object({ url: z.string().url(), sha: z.string(), summary: screenLintSummarySchema }).nullable(),
});

export type ScreenLintSummary = z.infer<typeof screenLintSummarySchema>;
export type LatestScreenLint = z.infer<typeof latestScreenLintSchema>;
