"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";

import { authApiClient } from "@/lib/api/authenticated-client";
import { clearLastProjectId } from "@/lib/navigation/last-project";
import { queryKeys } from "@/lib/query/keys";

export interface DeleteProjectResponse {
  id: string;
  deleted: true;
}

export function useDeleteProject() {
  const qc = useQueryClient();

  const mutation = useMutation({
    mutationFn: (projectId: string) =>
      authApiClient<DeleteProjectResponse>(`/projects/${projectId}`, {
        method: "DELETE",
      }),
    onSuccess: (_result, projectId) => {
      clearLastProjectId(projectId);
      qc.removeQueries({ queryKey: queryKeys.projects.detail(projectId) });
      void qc.invalidateQueries({ queryKey: queryKeys.projects.all });
      void qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
      void qc.invalidateQueries({ queryKey: queryKeys.files.all });
      void qc.invalidateQueries({ queryKey: queryKeys.suppliers.all });
      void qc.invalidateQueries({ queryKey: queryKeys.clients.all });
      void qc.invalidateQueries({ queryKey: queryKeys.subVendors.all });
      void qc.invalidateQueries({ queryKey: queryKeys.team.all });
    },
  });

  return {
    deleteProject: (projectId: string) => mutation.mutateAsync(projectId),
    isDeleting: mutation.isPending,
  };
}
