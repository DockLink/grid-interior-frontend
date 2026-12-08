"use client";

import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import { MaterialIcon } from "@/components/projects/hub/material-icon";
import { useDeleteProject } from "@/hooks/use-delete-project";
import { isAuthDisabled } from "@/lib/auth/dev-bypass";
import { ApiError } from "@/types/api";
import { NAV_ROUTES } from "@/types/navigation";
import type { Project } from "@/types/projects";

export function DeleteProjectModal({
  project,
  onClose,
  redirectTo = NAV_ROUTES.projects,
}: {
  project: Project;
  onClose: () => void;
  redirectTo?: string;
}) {
  const router = useRouter();
  const titleId = useId();
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const { deleteProject, isDeleting } = useDeleteProject();
  const [confirmationName, setConfirmationName] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const isConfirmed = confirmationName === project.name;

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isDeleting) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isDeleting, onClose]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isConfirmed || isDeleting) return;

    if (isAuthDisabled()) {
      toast.error("Enable auth in .env.local to delete projects on the server.");
      return;
    }

    setErrorMessage(null);
    try {
      await deleteProject(project.id);
      toast.success(`"${project.name}" permanently deleted`);
      onClose();
      router.replace(redirectTo);
    } catch (err) {
      let message = "Failed to delete project";
      if (err instanceof ApiError) {
        if (err.status === 403) {
          message = "Only Super Admins can permanently delete a project.";
        } else if (err.status === 404) {
          message = "Project not found or already deleted.";
        } else if (err.message) {
          message = err.message;
        }
      } else if (err instanceof Error) {
        message = err.message;
      }
      setErrorMessage(message);
      toast.error(message);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[300] flex items-center justify-center p-5 backdrop-blur-[3px]"
      style={{ background: "rgba(27,42,74,0.28)" }}
      onClick={() => {
        if (!isDeleting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[480px] overflow-hidden rounded-[20px] bg-white"
        style={{ boxShadow: "var(--neu-modal)" }}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--figma-border)] px-6 py-5">
          <div className="flex items-center gap-3">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-[12px] bg-[#FEE2E2] text-[#DC2626]">
              <MaterialIcon name="warning" outlined size={22} />
            </div>
            <div>
              <h2
                id={titleId}
                className="m-0 text-[16px] font-bold text-[var(--figma-navy)]"
              >
                Delete Project
              </h2>
              <p className="m-0 mt-0.5 text-xs text-[var(--figma-gray500)]">
                Permanent action · Cannot be undone
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={isDeleting}
            aria-label="Close modal"
            className="flex size-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border-none bg-transparent text-[var(--figma-gray400)] transition-colors hover:bg-[var(--figma-gray100)] hover:text-[var(--figma-navy)] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <MaterialIcon name="close" size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="px-6 py-5">
          <div className="mb-4 rounded-[12px] border border-[#FECACA] bg-[#FEF2F2] p-3.5 text-[13px] leading-relaxed text-[#991B1B]">
            <p className="m-0 font-semibold">
              This will permanently delete <span className="underline">{project.name}</span>.
            </p>
            <p className="m-0 mt-1.5 text-xs text-[#B91C1C]">
              All associated stages, tasks, hold requests, files, share links, and member, client,
              supplier, and sub-vendor links will be permanently removed.
            </p>
          </div>

          <label
            htmlFor={inputId}
            className="mb-2 block text-[13px] font-medium text-[var(--figma-navy)]"
          >
            Please type{" "}
            <span className="select-all rounded bg-[var(--figma-gray100)] px-1.5 py-0.5 font-mono text-xs font-semibold text-[#DC2626]">
              {project.name}
            </span>{" "}
            to confirm.
          </label>

          <input
            ref={inputRef}
            id={inputId}
            type="text"
            value={confirmationName}
            onChange={(e) => setConfirmationName(e.target.value)}
            placeholder={project.name}
            disabled={isDeleting}
            autoComplete="off"
            spellCheck={false}
            className="w-full rounded-[10px] border border-[var(--figma-border)] bg-white px-3.5 py-2.5 text-[13px] text-[var(--figma-navy)] outline-none transition-colors placeholder:text-[var(--figma-gray400)] focus:border-[#DC2626] focus:ring-2 focus:ring-[#FEE2E2] disabled:cursor-not-allowed disabled:bg-[var(--figma-gray50)]"
          />

          {errorMessage && (
            <p
              role="alert"
              className="m-0 mt-2.5 text-xs font-medium text-[#DC2626]"
            >
              {errorMessage}
            </p>
          )}

          <div className="mt-5 flex items-center justify-end gap-2.5">
            <button
              type="button"
              onClick={onClose}
              disabled={isDeleting}
              className="cursor-pointer rounded-[10px] border border-[var(--figma-border)] bg-white px-4 py-2 text-[13px] font-medium text-[var(--figma-gray500)] transition-colors hover:bg-[var(--figma-gray50)] hover:text-[var(--figma-navy)] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!isConfirmed || isDeleting}
              className="flex cursor-pointer items-center gap-1.5 rounded-[10px] border-none bg-[#DC2626] px-4 py-2 text-[13px] font-semibold text-white transition-all hover:bg-[#B91C1C] disabled:cursor-not-allowed disabled:bg-[#FCA5A5]"
            >
              <MaterialIcon name="delete_forever" outlined size={16} />
              {isDeleting ? "Deleting…" : "Delete this project"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
