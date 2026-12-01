import type { Query, QueryClient } from "@tanstack/react-query";

import { authApiClient } from "@/lib/api/authenticated-client";
import { queryKeys } from "@/lib/query/keys";
import type { DownloadUrlResponse } from "@/types/files";

/**
 * Presigned download URLs, cached per file id until shortly before they
 * expire. Every screen that needs a file URL (galleries, concept/3D previews,
 * avatars, drawings) shares one entry per file, so remounts and tab switches
 * cost no extra API calls while the URL is still valid.
 */

/** Refetch this long before the presigned URL actually expires. */
const EXPIRY_MARGIN_MS = 60_000;
/** Never reuse a URL longer than this, whatever the server says. */
const MAX_REUSE_MS = 30 * 60_000;
/** Keep unused URLs in memory this long (they are re-validated by expiry). */
const DOWNLOAD_URL_GC_MS = 30 * 60_000;

export function downloadUrlQueryKey(fileId: string) {
  return [...queryKeys.files.all, "downloadUrl", fileId] as const;
}

/** How long a URL can be reused. 0 (always refetch) when the expiry is unknown. */
export function downloadUrlFreshFor(data: DownloadUrlResponse | undefined): number {
  if (!data || typeof data.expiresAt !== "string" || !data.expiresAt) return 0;
  const expiresAtMs = Date.parse(data.expiresAt);
  if (!Number.isFinite(expiresAtMs)) return 0;
  // Hard cap guards against an unexpected expiry format (e.g. a duration
  // parsed as a far-future date) ever keeping a dead URL around.
  return Math.min(MAX_REUSE_MS, Math.max(0, expiresAtMs - Date.now() - EXPIRY_MARGIN_MS));
}

export async function fetchDownloadUrlRecord(fileId: string): Promise<DownloadUrlResponse> {
  const res = await authApiClient<{ data: DownloadUrlResponse }>(
    `/files/${fileId}/download-url`,
  );
  return res.data;
}

/** Query options shared by `fetchQuery` callers and `useQuery` hooks. */
export function downloadUrlQueryOptions(fileId: string) {
  return {
    queryKey: downloadUrlQueryKey(fileId),
    queryFn: () => fetchDownloadUrlRecord(fileId),
    staleTime: (query: Query<DownloadUrlResponse, Error, DownloadUrlResponse, readonly unknown[]>) =>
      downloadUrlFreshFor(query.state.data),
    gcTime: DOWNLOAD_URL_GC_MS,
  };
}

/** Returns a valid presigned URL, from cache when it has not (nearly) expired. */
export async function getCachedDownloadUrl(qc: QueryClient, fileId: string): Promise<string> {
  const record = await qc.fetchQuery(downloadUrlQueryOptions(fileId));
  return record.downloadUrl;
}

/** Drop a cached URL (file deleted, or replaced by a new version under the same id). */
export function forgetDownloadUrl(qc: QueryClient, fileId: string): void {
  qc.removeQueries({ queryKey: downloadUrlQueryKey(fileId), exact: true });
}

/**
 * After a file is uploaded, replaced or deleted in a project, mark every list
 * that can show it as stale so the next view picks it up (screens currently
 * open refetch immediately). Lets those lists use longer cache times safely.
 */
export function invalidateProjectFileLists(qc: QueryClient, projectId: string): void {
  void qc.invalidateQueries({ queryKey: ["project-gallery-files", projectId] });
  void qc.invalidateQueries({ queryKey: [...queryKeys.files.all, "recent", projectId] });
  void qc.invalidateQueries({ queryKey: [...queryKeys.files.all, "recentGlobal"] });
}
