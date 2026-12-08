/**
 * Which datasets each dashboard role actually displays
 * (hooks/use-dashboard-data.ts). Datasets a role never shows are not fetched.
 */
export type DashboardQueryRole = "admin" | "superadmin" | "lead" | "member";

export interface DashboardQueryPlan {
  /** Org-wide active projects (stats + project overview). */
  orgProjects: boolean;
  /** Pending hold requests (stats + attention). */
  holdRequests: boolean;
  /** Pending access requests (attention; leads see their projects only). */
  accessRequests: boolean;
  /** Projects the user leads (lead stats/overview + led today's tasks). */
  ledProjects: boolean;
  /** Projects the user is a member of (member stats/overview). */
  memberProjects: boolean;
}

export function dashboardQueryPlan(role: DashboardQueryRole): DashboardQueryPlan {
  const isOrgAdmin = role === "admin" || role === "superadmin";
  return {
    orgProjects: isOrgAdmin,
    holdRequests: isOrgAdmin,
    accessRequests: role !== "member",
    ledProjects: role === "lead",
    memberProjects: role === "member",
  };
}
