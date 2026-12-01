"use client";

import { useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import {
  TODAYS_TASKS_DATA,
  type TodaysTaskItem,
} from "@/components/dashboard/studio/demo-data";
import { useAuth } from "@/hooks/use-auth";
import { isAuthDisabled } from "@/lib/auth/dev-bypass";
import { mapTaskToTodaysItem } from "@/lib/dashboard/map-dashboard-data";
import { getActiveProjectsList, getOpenTasksWithAssignees } from "@/lib/dashboard/shared-queries";
import { queryKeys } from "@/lib/query/keys";
import { todayIsoDate } from "@/lib/suppliers/map-vendor-tasks";
import { assigneesFromRecords } from "@/lib/tasks/assignees";
import { mapTaskToView } from "@/lib/tasks/task-board";

export type TodaysTasksScope = "org" | "led" | "mine";

const DISPLAY_LIMIT = 16;

export function useTodaysTasks(options: {
  scope: TodaysTasksScope;
  ledProjectIds?: string[];
  enabled?: boolean;
}) {
  const qc = useQueryClient();
  const { user } = useAuth();
  const userId = user?.id ?? "";
  const authOff = isAuthDisabled();
  const ledProjectIds = options.ledProjectIds ?? [];
  const enabled =
    options.enabled !== false && !authOff && (options.scope !== "mine" || Boolean(userId));

  const { data, isLoading, error, refetch } = useQuery({
    queryKey: queryKeys.tasks.todays(options.scope, userId, ledProjectIds),
    queryFn: async () => {
      // Both pieces come from shared cache entries: open tasks + assignees are
      // shared with the Team Directory, active projects with useProjects /
      // useMyTasks. Same requests and filtering as before, fetched once.
      const [{ tasks, assigneeMap }, projectsRes] = await Promise.all([
        getOpenTasksWithAssignees(qc),
        getActiveProjectsList(qc),
      ]);

      const projectNameMap = Object.fromEntries(
        (projectsRes.data ?? []).map((p) => [p.id, p.name]),
      );

      return { tasks, assigneeMap, projectNameMap };
    },
    staleTime: 30_000,
    enabled,
  });

  const items: TodaysTaskItem[] = useMemo(() => {
    if (authOff) return TODAYS_TASKS_DATA;
    if (!data) return [];

    const today = todayIsoDate();
    const ledIds = new Set(ledProjectIds);
    const rows: { item: TodaysTaskItem; dueDate: string }[] = [];

    for (const task of data.tasks) {
      if (options.scope === "led" && !ledIds.has(task.projectId)) continue;

      const assignees = assigneesFromRecords(data.assigneeMap[task.id] ?? []);
      if (options.scope === "mine") {
        if (!assignees.some((a) => a.userId === userId)) continue;
      }

      const view = mapTaskToView(task, { assignees });
      if (view.dueDate > today) continue;

      const projectName = data.projectNameMap[task.projectId] ?? "Project";
      const targets =
        options.scope === "mine"
          ? assignees.filter((a) => a.userId === userId)
          : assignees.length > 0
            ? assignees
            : [null];

      for (const assignee of targets) {
        rows.push({
          item: mapTaskToTodaysItem(view, projectName, assignee),
          dueDate: view.dueDate,
        });
      }
    }

    rows.sort((a, b) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return a.item.title.localeCompare(b.item.title);
    });

    return rows.slice(0, DISPLAY_LIMIT).map((r) => r.item);
  }, [authOff, data, ledProjectIds, options.scope, userId]);

  return {
    items,
    isLoading: enabled && isLoading,
    error: error ? (error instanceof Error ? error.message : "Failed to load today's tasks") : null,
    refetch: () => refetch().then(() => undefined),
  };
}
