"use client";

import { useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";

import { authApiClient } from "@/lib/api/authenticated-client";
import { calendarDateFromApi } from "@/lib/projects/calendar-date";
import { PHASES, type ProjectPhase } from "@/lib/projects/design-tokens";
import { findStageTaskable, type PhaseDateRange } from "@/lib/projects/seed-phases";
import { queryKeys } from "@/lib/query/keys";
import { withTaskEndDate } from "@/lib/tasks/create-task-payload";
import type {
  Project,
  ProjectMemberAssignRequest,
  ProjectWithMembers,
  UpdateProjectRequest,
} from "@/types/projects";
import { PROJECT_LEAD_ROLE } from "@/types/projects";
import type { Task } from "@/types/tasks";

export interface UpdateProjectOptions {
  clientId?: string;
  selectedPhase?: ProjectPhase;
  initialPhase?: ProjectPhase;
  phaseDates?: Record<ProjectPhase, PhaseDateRange>;
  existingStages?: Task[];
  memberUserIds?: string[];
  projectLeadUserId?: string | null;
  updateMembers?: (
    payload: ProjectMemberAssignRequest,
    leadUserIds?: string[] | null,
  ) => Promise<ProjectWithMembers>;
  membersChanged?: boolean;
}

/**
 * Updates an existing project's core metadata, client link, stage statuses/dates,
 * and team assignments, then invalidates all affected React Query caches.
 */
export function useUpdateProject(projectId: string) {
  const qc = useQueryClient();

  const updateProject = useCallback(
    async (payload: UpdateProjectRequest, options?: UpdateProjectOptions) => {
      let project = await authApiClient<Project>(`/projects/${projectId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });

      const desiredClientId = options?.clientId ?? payload.client?.id;
      if (desiredClientId && project.client?.id !== desiredClientId) {
        await authApiClient(`/projects/${projectId}/links`, {
          method: "PATCH",
          body: JSON.stringify({ client_id: desiredClientId }),
        });
        project = await authApiClient<Project>(`/projects/${projectId}`);
      }

      if (options?.phaseDates && options.selectedPhase) {
        const existingStages = options.existingStages ?? [];
        const startIndex = Math.max(0, PHASES.indexOf(options.selectedPhase));
        const phaseChanged =
          options.initialPhase !== undefined && options.initialPhase !== options.selectedPhase;

        for (let order = 0; order < PHASES.length; order += 1) {
          const phase = PHASES[order];
          const existing = findStageTaskable(existingStages, phase);
          const range = options.phaseDates[phase];
          const desiredStart = range?.start ?? "";
          const desiredEnd = range?.end ?? "";

          if (!existing) {
            if (desiredStart || order <= startIndex) {
              const status =
                order < startIndex
                  ? ("COMPLETED" as const)
                  : order === startIndex
                    ? ("IN_PROGRESS" as const)
                    : undefined;
              await authApiClient("/tasks", {
                method: "POST",
                body: JSON.stringify(
                  withTaskEndDate({
                    project_id: projectId,
                    title: phase,
                    ...(desiredStart ? { start_date: desiredStart } : {}),
                    ...(desiredEnd ? { end_date: desiredEnd } : {}),
                    order,
                    taskable_type: "STAGE" as const,
                    ...(status ? { status } : {}),
                  }),
                ),
              });
            }
            continue;
          }

          if (phaseChanged) {
            if (order < startIndex && existing.status !== "COMPLETED") {
              await authApiClient(`/tasks/${existing.id}`, {
                method: "PATCH",
                body: JSON.stringify({ status: "COMPLETED" }),
              });
            } else if (order === startIndex && existing.status !== "IN_PROGRESS") {
              if (existing.status === "COMPLETED") {
                await authApiClient(`/tasks/${existing.id}/reopen`, {
                  method: "POST",
                  body: JSON.stringify({}),
                });
              }
              await authApiClient(`/tasks/${existing.id}`, {
                method: "PATCH",
                body: JSON.stringify({ status: "IN_PROGRESS" }),
              });
            } else if (order > startIndex && existing.status === "COMPLETED") {
              await authApiClient(`/tasks/${existing.id}/reopen`, {
                method: "POST",
                body: JSON.stringify({}),
              });
            }
          }

          const currentStart = calendarDateFromApi(existing.start_date);
          const currentEnd = existing.end_date ? calendarDateFromApi(existing.end_date) : "";
          if (desiredStart && (desiredStart !== currentStart || desiredEnd !== currentEnd)) {
            await authApiClient(`/tasks/${existing.id}/dates`, {
              method: "PATCH",
              body: JSON.stringify({
                start_date: desiredStart,
                ...(desiredEnd ? { end_date: desiredEnd } : {}),
              }),
            });
          }
        }
      }

      if (options?.membersChanged && options.updateMembers) {
        const leadId = options.projectLeadUserId ?? null;
        const baseIds = options.memberUserIds ?? [];
        const uniqueIds = leadId
          ? [...new Set([...baseIds, leadId])]
          : [...new Set(baseIds)];
        const membersPayload: ProjectMemberAssignRequest = {
          members: uniqueIds.map((user_id) => ({
            user_id,
            status: "ACTIVE",
            role: leadId && user_id === leadId ? PROJECT_LEAD_ROLE : "MEMBER",
          })),
        };
        await options.updateMembers(membersPayload, leadId ? [leadId] : []);
      }

      await Promise.all([
        qc.invalidateQueries({ queryKey: queryKeys.projects.detail(projectId) }),
        qc.invalidateQueries({ queryKey: queryKeys.projects.all }),
        qc.invalidateQueries({ queryKey: ["projects", "taskables", projectId] }),
        qc.invalidateQueries({ queryKey: queryKeys.projects.members(projectId) }),
        qc.invalidateQueries({ queryKey: queryKeys.projectLinks.detail(projectId) }),
        qc.invalidateQueries({ queryKey: queryKeys.clients.all }),
      ]);

      return project;
    },
    [projectId, qc],
  );

  return { updateProject };
}
