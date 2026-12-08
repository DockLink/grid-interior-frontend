import type { SidebarRole } from "@/lib/navigation/sidebar-role";
import { isGuestProjectMember } from "@/lib/user/guest";
import { PROJECT_LEAD_ROLE, type ProjectMember } from "@/types/projects";

export function canManageProject(role: SidebarRole, isViewer = false): boolean {
  if (role === "guest" || isViewer) return false;
  return role === "superadmin" || role === "admin" || role === "lead";
}

/** Create, assign, and update tasks. Project managers, plus active project members. */
export function canManageTasks(
  role: SidebarRole,
  isViewer = false,
  isProjectMember = false,
): boolean {
  if (role === "guest" || isViewer) return false;
  return canManageProject(role, isViewer) || isProjectMember;
}

/** Active MEMBER or project lead. Viewers and guests are not contributors. */
export function isActiveProjectMember(
  members: ProjectMember[],
  userId: string | undefined,
): boolean {
  if (!userId) return false;
  const membership = members.find((m) => m.user_id === userId && m.status === "ACTIVE");
  if (!membership) return false;
  if (membership.role === "VIEWER" || isGuestProjectMember(membership)) return false;
  return membership.role === "MEMBER" || membership.role === PROJECT_LEAD_ROLE;
}

export function canViewHoldRequests(role: SidebarRole): boolean {
  return role === "superadmin" || role === "admin";
}

export function canViewAdminInsights(role: SidebarRole): boolean {
  return role === "superadmin" || role === "admin";
}

/** Org-level admins can edit all project fields (same as create flow). */
export function canEditProjectDetails(orgRole: SidebarRole): boolean {
  return orgRole === "superadmin" || orgRole === "admin";
}

/** Only Super Admins can permanently delete a project (enforced by DELETE /v2/projects/:project_id). */
export function canDeleteProject(orgRole: SidebarRole): boolean {
  return orgRole === "superadmin";
}

export function canAccessProjectDetail(
  role: SidebarRole,
  isAssigned: boolean,
  fullViewAccess = false,
): boolean {
  if (role === "superadmin" || role === "admin") return true;
  if (role === "member" || role === "lead") return true;
  if (fullViewAccess) return true;
  return isAssigned;
}

/** Guests cannot download; team members get complete view access (incl. downloads) on any project. */
export function canDownloadProjectFiles(role: SidebarRole, _isViewer = false): boolean {
  if (role === "guest") return false;
  return true;
}

/**
 * BOQ and commercial financial surfaces.
 * Guests / project viewers (Social Media–style restricted access) are blocked.
 */
export function canViewBoqFinancials(role: SidebarRole, isViewer = false): boolean {
  if (role === "guest" || isViewer) return false;
  return true;
}
