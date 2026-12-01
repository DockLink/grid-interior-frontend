import type { QueryClient } from "@tanstack/react-query";

import { authApiClient } from "@/lib/api/authenticated-client";
import { isTaskCompleted } from "@/lib/projects/map-stages";
import { toProjectsQueryString } from "@/lib/projects/query-string";
import { queryKeys } from "@/lib/query/keys";
import { toTasksQueryString } from "@/lib/tasks/query-string";
import type { ProjectsListResponse, ProjectsQueryParams } from "@/types/projects";
import type { Task, TaskAssigneeRecord, TasksListResponse } from "@/types/tasks";

/**
 * Data several dashboard / team hooks used to fetch separately under their own
 * keys. Reading it through one shared cache entry means it is requested once
 * and reused (concurrent callers are also de-duplicated by React Query).
 */

const SHARED_STALE_MS = 30_000;

/** Same params (and so the same cache entry) as the dashboard's `useProjects` call. */
const ACTIVE_PROJECTS_PARAMS: ProjectsQueryParams = { status: "ACTIVE", limit: 100 };

/** `/projects?status=ACTIVE&limit=100`, shared with `useProjects` via its list key. */
export function getActiveProjectsList(qc: QueryClient): Promise<ProjectsListResponse> {
  return qc.fetchQuery({
    queryKey: queryKeys.projects.list(ACTIVE_PROJECTS_PARAMS),
    queryFn: () =>
      authApiClient<ProjectsListResponse>(
        `/projects${toProjectsQueryString(ACTIVE_PROJECTS_PARAMS)}`,
      ),
    staleTime: SHARED_STALE_MS,
  });
}

export interface OpenTasksWithAssignees {
  /** Not-completed TASKs from `/tasks?taskable_type=TASK&limit=200&depth=0`. */
  tasks: Task[];
  /** Batch assignee records for those tasks ({} if that lookup failed). */
  assigneeMap: Record<string, TaskAssigneeRecord[]>;
}

async function fetchOpenTasksWithAssignees(): Promise<OpenTasksWithAssignees> {
  const tasksRes = await authApiClient<TasksListResponse>(
    `/tasks${toTasksQueryString({ taskable_type: "TASK", limit: 200, depth: 0 })}`,
  );
  const tasks: Task[] = (tasksRes.data ?? []).filter((t) => !isTaskCompleted(t.status));

  let assigneeMap: Record<string, TaskAssigneeRecord[]> = {};
  if (tasks.length > 0) {
    try {
      assigneeMap = await authApiClient<Record<string, TaskAssigneeRecord[]>>(
        "/tasks/batch-assignees",
        {
          method: "POST",
          body: JSON.stringify({ task_ids: tasks.map((t) => t.id) }),
        },
      );
    } catch {
      assigneeMap = {};
    }
  }
  return { tasks, assigneeMap };
}

/**
 * Open tasks + their assignees — shared by Today's Tasks (dashboard) and the
 * Team Directory open-task counts. Lives under `queryKeys.tasks.all`, so every
 * task mutation that invalidates tasks also invalidates this.
 */
export function getOpenTasksWithAssignees(
  qc: QueryClient,
  options: { force?: boolean } = {},
): Promise<OpenTasksWithAssignees> {
  return qc.fetchQuery({
    queryKey: [...queryKeys.tasks.all, "openWithAssignees", 200] as const,
    queryFn: fetchOpenTasksWithAssignees,
    staleTime: options.force ? 0 : SHARED_STALE_MS,
  });
}
