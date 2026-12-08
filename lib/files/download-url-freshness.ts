import type { DownloadUrlResponse } from "@/types/files";

/** Refetch this long before the presigned URL actually expires. */
export const EXPIRY_MARGIN_MS = 60_000;
/** Never reuse a URL longer than this, whatever the server says. */
export const MAX_REUSE_MS = 30 * 60_000;

/**
 * How long a presigned URL may be reused from cache. 0 (always refetch) when
 * the expiry is missing or unparseable; never past expiry minus a margin;
 * never longer than MAX_REUSE_MS.
 */
export function downloadUrlFreshFor(
  data: DownloadUrlResponse | undefined,
  now: number = Date.now(),
): number {
  if (!data || typeof data.expiresAt !== "string" || !data.expiresAt) return 0;
  const expiresAtMs = Date.parse(data.expiresAt);
  if (!Number.isFinite(expiresAtMs)) return 0;
  return Math.min(MAX_REUSE_MS, Math.max(0, expiresAtMs - now - EXPIRY_MARGIN_MS));
}

/**
 * Files whose URL should be requested now: no URL yet and (when lazy loading
 * is supported) the tile has been on or near the screen.
 */
export function filesNeedingUrls<T extends { id: string }>(
  files: T[],
  urls: Record<string, string>,
  lazySupported: boolean,
  visibleIds: ReadonlySet<string>,
): T[] {
  return files.filter((f) => !urls[f.id] && (!lazySupported || visibleIds.has(f.id)));
}
