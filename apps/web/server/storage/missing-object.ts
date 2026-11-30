/**
 * True only when a storage download says the object itself does not exist (S3 or Supabase).
 * Outages, denials and a missing bucket stay server failures.
 */
export function isMissingStorageObject(error: unknown): boolean {
  const { statusCode, message } = (error ?? {}) as { statusCode?: unknown; message?: unknown };
  // Supabase also answers 404 when the whole bucket is gone, which is a configuration failure.
  if (message === "Bucket not found") return false;
  return String(statusCode) === "404" || statusCode === "NoSuchKey";
}
