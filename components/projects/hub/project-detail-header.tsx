"use client";

import Link from "next/link";
import { useState } from "react";

import { useProjectContext } from "@/components/projects/project-context";
import { DeleteProjectModal } from "@/components/projects/hub/delete-project-modal";
import { EditProjectModal } from "@/components/projects/hub/edit-project-modal";
import { MaterialIcon } from "@/components/projects/hub/material-icon";
import { ProjectSubNav } from "@/components/projects/hub/project-sub-nav";
import { StatusBadge } from "@/components/projects/hub/status-badge";
import { useAuth } from "@/hooks/use-auth";
import { getPrimaryRole } from "@/lib/auth/rbac";
import { toSidebarRole } from "@/lib/navigation/sidebar-role";
import {
  formatProjectStartDate,
  projectStatusLabel,
} from "@/lib/projects/map-project-overview";
import { canDeleteProject, canEditProjectDetails } from "@/lib/projects/permissions";
import { clientRoute, NAV_ROUTES } from "@/types/navigation";

export function ProjectDetailHeader({ projectId }: { projectId: string }) {
  const { project, isLoading } = useProjectContext();
  const { user } = useAuth();
  const [editHover, setEditHover] = useState(false);
  const [deleteHover, setDeleteHover] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const orgRole = toSidebarRole(user?.roles ? getPrimaryRole(user.roles) : null);
  const canEdit = canEditProjectDetails(orgRole);
  const canDelete = canDeleteProject(orgRole);

  if (isLoading) {
    return (
      <div className="bg-white px-10 py-7 text-[13px] text-[var(--figma-gray500)]">
        Loading project…
      </div>
    );
  }

  if (!project) return null;

  const clientName = project.client?.name ?? "No client";
  const startDate = formatProjectStartDate(project.start_date);
  const status = projectStatusLabel(project.status);

  return (
    <div className="bg-white px-10 pt-7">
      <Link
        href={NAV_ROUTES.projects}
        className="mb-4 flex items-center gap-1.5 text-[13px] text-[var(--figma-gray500)] no-underline transition-colors hover:text-[var(--figma-teal)]"
      >
        <MaterialIcon name="arrow_back" outlined size={18} />
        Projects
      </Link>

      <div className="mb-2.5 flex flex-wrap items-start justify-between gap-5">
        <div>
          <div className="mb-1.5 flex flex-wrap items-center gap-3">
            <h1 className="m-0 text-[26px] font-bold text-[var(--figma-navy)]">{project.name}</h1>
            <StatusBadge status={status} />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {project.client?.id ? (
              <Link
                href={clientRoute(project.client.id)}
                className="flex cursor-pointer items-center gap-1.5 no-underline font-[inherit]"
              >
                <div className="flex size-[26px] shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[var(--figma-navy)] to-[var(--figma-teal)] text-[9px] font-bold text-white">
                  {clientName
                    .split(" ")
                    .map((n) => n[0])
                    .slice(0, 2)
                    .join("")}
                </div>
                <span className="text-[13px] font-medium text-[var(--figma-teal)] hover:underline">
                  {clientName}
                </span>
              </Link>
            ) : (
              <span className="text-[13px] font-medium text-[var(--figma-teal)]">{clientName}</span>
            )}
            <span className="text-[var(--figma-border)]">·</span>
            <span className="text-xs text-[var(--figma-gray500)]">
              {project.description?.trim() || "Interior Design"}
            </span>
            <span className="text-[var(--figma-border)]">·</span>
            <span className="text-xs text-[var(--figma-gray500)]">Since {startDate}</span>
          </div>
        </div>
        {(canDelete || canEdit) && (
          <div className="flex shrink-0 items-center gap-2">
            {canDelete && (
              <button
                type="button"
                onClick={() => setShowDeleteModal(true)}
                onMouseEnter={() => setDeleteHover(true)}
                onMouseLeave={() => setDeleteHover(false)}
                aria-label="Delete project"
                title="Delete project"
                className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border-none transition-all duration-150"
                style={{
                  background: deleteHover ? "#FEE2E2" : "#fff",
                  boxShadow: "var(--neu-raised)",
                }}
              >
                <MaterialIcon
                  name="delete"
                  outlined
                  size={18}
                  className={deleteHover ? "text-[#DC2626]" : "text-[var(--figma-gray500)]"}
                />
              </button>
            )}
            {canEdit && (
              <button
                type="button"
                onClick={() => setShowEditModal(true)}
                onMouseEnter={() => setEditHover(true)}
                onMouseLeave={() => setEditHover(false)}
                aria-label="Edit project details"
                title="Edit project details"
                className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-[10px] border-none transition-all duration-150"
                style={{
                  background: editHover ? "var(--figma-gray100)" : "#fff",
                  boxShadow: "var(--neu-raised)",
                }}
              >
                <MaterialIcon name="edit" outlined size={18} className="text-[var(--figma-gray500)]" />
              </button>
            )}
          </div>
        )}
      </div>

      <ProjectSubNav projectId={projectId} />
      <div className="mt-2.5 h-px bg-[var(--figma-border)]" />
      {showEditModal && (
        <EditProjectModal project={project} onClose={() => setShowEditModal(false)} />
      )}
      {showDeleteModal && (
        <DeleteProjectModal project={project} onClose={() => setShowDeleteModal(false)} />
      )}
    </div>
  );
}
