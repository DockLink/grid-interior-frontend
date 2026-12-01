import type { QueryClient } from "@tanstack/react-query";

import { authApiClient } from "@/lib/api/authenticated-client";
import { queryKeys } from "@/lib/query/keys";
import type { ProjectLinksApi } from "@/types/project-links";

/**
 * Raw `/projects/{id}/links` responses, cached per project and shared by the
 * supplier and sub-vendor profile pages (which scan every project's links).
 *
 * Lives under the `queryKeys.projectLinks.detail(id)` prefix, so every
 * existing link mutation that invalidates that key also invalidates this one.
 */
const RAW_LINKS_STALE_MS = 5 * 60_000;

export function rawProjectLinksKey(projectId: string) {
  return [...queryKeys.projectLinks.detail(projectId), "raw"] as const;
}

export function fetchRawProjectLinksCached(
  qc: QueryClient,
  projectId: string,
  options: { force?: boolean } = {},
): Promise<ProjectLinksApi> {
  return qc.fetchQuery({
    queryKey: rawProjectLinksKey(projectId),
    queryFn: () => authApiClient<ProjectLinksApi>(`/projects/${projectId}/links`),
    staleTime: options.force ? 0 : RAW_LINKS_STALE_MS,
  });
}
