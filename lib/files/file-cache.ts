import type { Query, QueryClient } from "@tanstack/react-query";

import { authApiClient } from "@/lib/api/authenticated-client";
import { downloadUrlFreshFor } from "@/lib/files/download-url-freshness";
import { projectFileListPrefixes } from "@/lib/files/file-list-keys";
import { queryKeys } from "@/lib/query/keys";
import type { DownloadUrlResponse } from "@/types/files";

/**
 * Presigned download URLs, cached per file id until shortly before they
 * expire. Every screen that needs a file URL (galleries, concept/3D previews,
 * avatars, drawings) shares one entry per file, so remounts and tab switches
 * cost no extra API calls while the URL is still valid.
 */

/** Keep unused URLs in memory this long (they are re-validated by expiry). */
const DOWNLOAD_URL_GC_MS = 30 * 60_000;

export function downloadUrlQueryKey(fileId: string) {
  return queryKeys.files.downloadUrl(fileId);
}

export { downloadUrlFreshFor };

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
  for (const queryKey of projectFileListPrefixes(projectId)) {
    void qc.invalidateQueries({ queryKey });
  }
}
