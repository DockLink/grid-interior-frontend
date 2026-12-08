"use client";

import { useMemo } from "react";
import { toast } from "sonner";

import {
  ATTENTION_DATA,
  FILE_ACTIVITY_DATA,
  LEAD_ATTENTION_DATA,
  MEMBER_ATTENTION_DATA,
  type AttentionItem,
  type FileActivityItem,
  type ProjectOverviewItem,
  type StatItem,
  type TodaysTaskItem,
} from "@/components/dashboard/studio/demo-data";
import { useAuth } from "@/hooks/use-auth";
import { dashboardQueryPlan } from "@/lib/dashboard/role-queries";
import { useAccessRequests } from "@/hooks/use-access-requests";
import { useHoldRequests } from "@/hooks/use-project-hold-requests";
import { useLedProjects } from "@/hooks/use-led-projects";
import { useMemberProjects } from "@/hooks/use-member-projects";
import { useMyReminders } from "@/hooks/use-my-reminders";
import { useMyTasks } from "@/hooks/use-my-tasks";
import { useNotifications } from "@/hooks/use-notifications";
import { useProjects } from "@/hooks/use-projects";
import { useGlobalRecentFiles } from "@/hooks/use-global-recent-files";
import { useTodaysTasks, type TodaysTasksScope } from "@/hooks/use-todays-tasks";
import { useUsers } from "@/hooks/use-users";
import { isAuthDisabled } from "@/lib/auth/dev-bypass";
import {
  buildAdminStats,
  buildFileActivity,
  buildLeadStats,
  buildMemberStats,
  buildSuperAdminStats,
  mapAccessRequestToAttention,
  mapHoldRequestToAttention,
  mapProjectToOverview,
  mapTaskToAttention,
} from "@/lib/dashboard/map-dashboard-data";
import { calendarDateFromApi } from "@/lib/projects/calendar-date";
import { todayIsoDate } from "@/lib/suppliers/map-vendor-tasks";
import { getUserInitials, getUserListPrimaryLabel } from "@/lib/user/display";
import { clientRoute } from "@/types/navigation";

export type DashboardRole = "admin" | "superadmin" | "lead" | "member";

/** User names only label file uploads and the super-admin user count. */
const DASHBOARD_USERS_STALE_MS = 5 * 60_000;

function todaysScopeForRole(role: DashboardRole): TodaysTasksScope {
  if (role === "lead") return "led";
  if (role === "member") return "mine";
  return "org";
}

export function useDashboardData(role: DashboardRole) {
  const authDisabled = isAuthDisabled();
  const { user } = useAuth();

  // Only load what this role's dashboard actually shows (see stats / attention
  // / projectOverview below). Disabled queries report isLoading=false, so the
  // isLoading gate below is unaffected.
  const queryPlan = dashboardQueryPlan(role);

  const { projects, isLoading: projectsLoading } = useProjects(
    {
      status: "ACTIVE",
      limit: 100,
    },
    { enabled: queryPlan.orgProjects },
  );
  // Every role needs uploader names for file activity; the list rarely changes.
  const { users, isLoading: usersLoading } = useUsers(
    { limit: 100 },
    { staleTime: DASHBOARD_USERS_STALE_MS },
  );
  const { requests: accessRequests, isLoading: accessLoading } = useAccessRequests(
    {
      status: "PENDING",
      page: 1,
      limit: 50,
    },
    { enabled: queryPlan.accessRequests },
  );
  const { requests: holdRequests, isLoading: holdsLoading } = useHoldRequests(
    {
      status: "PENDING",
      limit: 100,
    },
    { enabled: queryPlan.holdRequests },
  );
  const { tasks: myTasks, projectNameMap, isLoading: myTasksLoading } = useMyTasks();
  const {
    ledProjects,
    ledProjectIds: allLedProjectIds,
    rawProjects: ledRawProjects,
    isLoading: ledLoading,
  } = useLedProjects(undefined, { enabled: queryPlan.ledProjects });
  const { memberProjects, rawProjects: memberRawProjects, isLoading: memberLoading } =
    useMemberProjects(undefined, { enabled: queryPlan.memberProjects });
  const todaysScope = todaysScopeForRole(role);
  const {
    items: todaysTasks,
    isLoading: todaysTasksLoading,
  } = useTodaysTasks({
    scope: todaysScope,
    ledProjectIds: todaysScope === "led" ? allLedProjectIds : [],
  });
  const {
    notifications,
    processAccessRequest,
    processHoldRequest,
    refetch: refetchNotifications,
  } = useNotifications();
  const { files: recentFiles } = useGlobalRecentFiles();
  const { reminders } = useMyReminders();

  const today = todayIsoDate();

  const todaysTasksWithReminders: TodaysTaskItem[] = useMemo(() => {
    if (authDisabled) return todaysTasks;
    const name = user ? getUserListPrimaryLabel(user) : "You";
    const initials = user ? getUserInitials(user) : "Y";
    const dueReminders = reminders
      .filter((reminder) => calendarDateFromApi(reminder.follow_up_date) === today)
      .map((reminder) => ({
        id: `reminder:${reminder.id}`,
        title: reminder.name,
        project: reminder.company?.trim() || "Follow-up",
        href: clientRoute(reminder.id),
        status: "todo" as const,
        priority: reminder.overdue ? ("high" as const) : ("medium" as const),
        overdue: reminder.overdue,
        assignee: { name, initials, color: "#0E7C86" },
      }));
    return [...dueReminders, ...todaysTasks];
  }, [authDisabled, reminders, today, todaysTasks, user]);

  const uploaderById = useMemo(() => {
    const map: Record<string, string> = {};
    for (const u of users) {
      map[u.id] = getUserListPrimaryLabel(u);
    }
    return map;
  }, [users]);

  const openTasks = useMemo(
    () => myTasks.filter((t) => t.status !== "done"),
    [myTasks],
  );
  const overdueTasks = useMemo(
    () => myTasks.filter((t) => t.dueDate < today && t.status !== "done"),
    [myTasks, today],
  );

  const fileActivity: FileActivityItem[] = useMemo(
    () =>
      buildFileActivity({
        recentFiles,
        notifications,
        authDisabled,
        demoData: FILE_ACTIVITY_DATA,
        uploaderById,
      }),
    [recentFiles, notifications, authDisabled, uploaderById],
  );

  const stats: StatItem[] = useMemo(() => {
    if (role === "superadmin") {
      return buildSuperAdminStats({
        activeProjects: projects.length,
        totalUsers: users.length,
        pendingAccess: accessRequests.length,
        openTasks: openTasks.length,
      });
    }
    if (role === "admin") {
      return buildAdminStats({
        activeProjects: projects.length,
        pendingAccess: accessRequests.length,
        pendingHolds: holdRequests.length,
        openTasks: openTasks.length,
      });
    }
    if (role === "lead") {
      return buildLeadStats({
        ledProjects: ledProjects.length,
        openTasks: openTasks.length,
        overdueTasks: overdueTasks.length,
      });
    }
    return buildMemberStats({
      assignedProjects: memberProjects.length,
      openTasks: openTasks.length,
      overdueTasks: overdueTasks.length,
    });
  }, [
    role,
    projects.length,
    users.length,
    accessRequests.length,
    holdRequests.length,
    openTasks.length,
    overdueTasks.length,
    ledProjects.length,
    memberProjects.length,
  ]);

  const attention: AttentionItem[] = useMemo(() => {
    if (authDisabled) {
      if (role === "member") return MEMBER_ATTENTION_DATA;
      if (role === "lead") return LEAD_ATTENTION_DATA;
      return ATTENTION_DATA;
    }

    if (role === "member") {
      return myTasks
        .filter((t) => t.status !== "done" && t.dueDate <= today)
        .slice(0, 5)
        .map((t) => mapTaskToAttention(t, projectNameMap[t.raw.projectId] ?? "Project"));
    }

    const items: AttentionItem[] = [];
    const ledIds = new Set(allLedProjectIds);

    if (role === "admin" || role === "superadmin") {
      items.push(...accessRequests.slice(0, 5).map(mapAccessRequestToAttention));
      // API list only. TEAM_LEAD's GET is empty, and this dashboard must not
      // rebuild a pending-hold queue from led projects.
      items.push(...holdRequests.slice(0, 5).map(mapHoldRequestToAttention));
    } else if (role === "lead") {
      items.push(
        ...accessRequests
          .filter((a) => a.projectId && ledIds.has(a.projectId))
          .slice(0, 5)
          .map(mapAccessRequestToAttention),
      );
    }

    return items.slice(0, 8);
  }, [
    authDisabled,
    role,
    accessRequests,
    holdRequests,
    allLedProjectIds,
    myTasks,
    projectNameMap,
    today,
  ]);

  const projectOverview: ProjectOverviewItem[] = useMemo(() => {
    if (role === "lead") {
      return ledRawProjects.slice(0, 6).map(mapProjectToOverview);
    }
    if (role === "member") {
      return memberRawProjects.slice(0, 6).map(mapProjectToOverview);
    }
    return projects.slice(0, 6).map(mapProjectToOverview);
  }, [role, projects, ledRawProjects, memberRawProjects]);

  // Notification polling must not gate the whole dashboard — background
  // refreshes would otherwise blank the page into skeletons (auto-"refresh").
  const isLoading =
    !authDisabled &&
    (projectsLoading ||
      accessLoading ||
      holdsLoading ||
      myTasksLoading ||
      todaysTasksLoading ||
      (role === "superadmin" && usersLoading) ||
      (role === "lead" && ledLoading) ||
      (role === "member" && memberLoading));

  async function handleAttentionAction(item: AttentionItem, action: "approve" | "decline") {
    if (!item.sourceId) return;
    try {
      if (item.type === "access") {
        await processAccessRequest({
          accessRequestId: item.sourceId,
          action: action === "approve" ? "approve" : "reject",
          grantedRole: action === "approve" ? "MEMBER" : undefined,
        });
        toast.success(action === "approve" ? "Access request approved" : "Access request declined");
      } else if (item.type === "hold") {
        if (role !== "superadmin") return;
        await processHoldRequest({
          taskableHoldRequestId: item.sourceId,
          action: action === "approve" ? "approve" : "reject",
        });
        toast.success(action === "approve" ? "Hold request approved" : "Hold request declined");
      }
      await refetchNotifications();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Action failed");
    }
  }

  return {
    stats,
    attention,
    projects: projectOverview,
    todaysTasks: todaysTasksWithReminders,
    fileActivity,
    isLoading,
    authDisabled,
    handleAttentionAction,
  };
}
