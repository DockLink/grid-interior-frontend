"use client";

import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import {
  ProjectWizardModal,
  type ProjectWizardValues,
} from "@/components/projects/hub/project-wizard-modal";
import { useCreateProject } from "@/hooks/use-create-project";
import { isAuthDisabled } from "@/lib/auth/dev-bypass";
import { stagesFromUserRanges } from "@/lib/projects/seed-phases";
import { queryKeys } from "@/lib/query/keys";
import type { CreateProjectRequest } from "@/types/projects";

export function NewProjectModal({
  onClose,
  onCreate,
  onCreated,
  preselectedClientId,
  redirectOnCreate = true,
  isHistorical = false,
}: {
  onClose: () => void;
  onCreate?: () => void;
  onCreated?: (projectId: string) => void;
  preselectedClientId?: string;
  redirectOnCreate?: boolean;
  isHistorical?: boolean;
}) {
  const router = useRouter();
  const qc = useQueryClient();
  const { createProject } = useCreateProject();

  const handleCreate = async (values: ProjectWizardValues) => {
    if (isAuthDisabled()) {
      toast.error("Enable auth in .env.local to create projects on the server.");
      return;
    }

    if (!values.selectedClient) {
      toast.error("Please select a client");
      return;
    }

    const startPhase = values.selectedPhase ?? "Consultation";
    const payload: CreateProjectRequest = {
      name: values.projectName.trim(),
      main_type: values.mainType || undefined,
      sub_type: values.subType || undefined,
      start_date: values.startDate,
      ...(values.projectEndDate ? { end_date: values.projectEndDate } : {}),
      location: values.address.trim() || undefined,
      latitude: values.latitude ?? undefined,
      longitude: values.longitude ?? undefined,
      client: { id: values.selectedClient },
      ...(isHistorical ? { status: "INACTIVE" } : {}),
    };

    try {
      const created = await createProject(payload, {
        clientId: values.selectedClient,
        memberUserIds: values.selectedTeam.length ? values.selectedTeam : undefined,
        projectLeadUserId: values.coordinator || null,
        stages: stagesFromUserRanges(values.phaseDates, startPhase),
      });

      await qc.invalidateQueries({ queryKey: queryKeys.projects.all });
      toast.success(`"${values.projectName}" created`);
      onCreate?.();
      onCreated?.(created.id);
      if (redirectOnCreate) {
        router.push(
          isHistorical ? `/projects/historical/${created.id}` : `/projects/${created.id}`,
        );
      } else {
        onClose();
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to create project");
    }
  };

  return (
    <ProjectWizardModal
      mode="create"
      onClose={onClose}
      onSubmit={handleCreate}
      preselectedClientId={preselectedClientId}
    />
  );
}
