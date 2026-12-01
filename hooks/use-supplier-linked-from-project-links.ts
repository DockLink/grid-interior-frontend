"use client";

import { useCallback, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { isAuthDisabled } from "@/lib/auth/dev-bypass";
import { stageToPhase } from "@/lib/projects/map-project-hub";
import { rawLinksIncludeSupplier, supplierLinkRowsFromRaw } from "@/lib/projects/map-project-links";
import { fetchRawProjectLinksCached } from "@/lib/projects/project-links-cache";
import { queryKeys } from "@/lib/query/keys";
import { mapWithConcurrency } from "@/lib/utils";
import type { SupplierLinkedProject } from "@/types/project-links";
import type { ProjectCardView } from "@/types/projects";

const LINK_FETCH_CONCURRENCY = 5;

export function useSupplierLinkedFromProjectLinks(
  supplierId: string,
  projects: ProjectCardView[],
  options: { enabled?: boolean } = {},
) {
  const enabled =
    options.enabled !== false && Boolean(supplierId) && projects.length > 0 && !isAuthDisabled();
  const projectIdsKey = projects.map((p) => p.id).slice().sort().join(",");
  const qc = useQueryClient();
  // An explicit refetch() (e.g. after linking) bypasses the per-project cache.
  const forceNextRef = useRef(false);

  const { data, isLoading, isFetching, error, refetch } = useQuery({
    queryKey: [...queryKeys.suppliers.linkedProjects(supplierId), projectIdsKey],
    enabled,
    staleTime: 0,
    refetchOnMount: "always",
    queryFn: async () => {
      const force = forceNextRef.current;
      forceNextRef.current = false;
      // Each project's links are cached (5 min) and shared across supplier /
      // sub-vendor pages, so this list re-computes for free on revisits.
      // Link mutations invalidate the per-project entries they change.
      const results = await mapWithConcurrency(projects, LINK_FETCH_CONCURRENCY, async (project) => {
        const raw = await fetchRawProjectLinksCached(qc, project.id, { force });
        return { project, raw };
      });
      return results
        .filter(({ raw }) => rawLinksIncludeSupplier(raw, supplierId))
        .map(({ project, raw }): SupplierLinkedProject => {
          const role =
            supplierLinkRowsFromRaw(raw).find((row) => row.supplier_id === supplierId)?.role ??
            "Supplier";
          return {
            projectId: project.id,
            name: project.name,
            phase: stageToPhase(project.currentStage),
            status: project.status === "Inactive" ? "at-risk" : "on-track",
            role: role || "Supplier",
          };
        });
    },
  });

  const forcedRefetch = useCallback(() => {
    forceNextRef.current = true;
    return refetch().then(() => undefined);
  }, [refetch]);

  return {
    linkedFromProjectLinks: data ?? [],
    isLoading: enabled && isLoading,
    isFetching: enabled && isFetching,
    error: error ? (error instanceof Error ? error.message : "Failed to load linked projects") : null,
    refetch: forcedRefetch,
  };
}
