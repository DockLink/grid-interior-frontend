"use client";

import { useMemo } from "react";
import { toast } from "sonner";

import { useProjectContext } from "@/components/projects/project-context";
import {
  ProjectWizardModal,
  type ProjectWizardValues,
} from "@/components/projects/hub/project-wizard-modal";
import { useProjectMembers } from "@/hooks/use-project-members";
import { useProjectTaskables } from "@/hooks/use-project-taskables";
import { useUpdateProject } from "@/hooks/use-update-project";
import { isAuthDisabled } from "@/lib/auth/dev-bypass";
import { distanceFromOfficeKm } from "@/lib/maps/distance";
import { calendarDateFromApi } from "@/lib/projects/calendar-date";
import {
  PHASES,
  PROJECT_MAIN_TYPES,
  type ProjectMainType,
  type ProjectPhase,
} from "@/lib/projects/design-tokens";
import { resolveCurrentPhase } from "@/lib/projects/map-project-hub";
import {
  emptyPhaseRanges,
  findStageTaskable,
  type PhaseDateRange,
} from "@/lib/projects/seed-phases";
import type { Project, UpdateProjectRequest } from "@/types/projects";

function toMainType(value: string | null | undefined): ProjectMainType | "" {
  if (!value) return "";
  return (PROJECT_MAIN_TYPES as readonly string[]).includes(value)
    ? (value as ProjectMainType)
    : "";
}

function sameStringSet(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const setA = new Set(a);
  return b.every((item) => setA.has(item));
}

export function EditProjectModal({
  project,
  onClose,
}: {
  project: Project;
  onClose: () => void;
}) {
  const { refetch } = useProjectContext();
  const { members, projectLeadUserIds, isLoading: membersLoading, updateMembers } =
    useProjectMembers();
  const { tasks: stageTasks, isLoading: stagesLoading } = useProjectTaskables(
    project.id,
    "STAGE",
    { limit: 50 },
  );
  const { updateProject } = useUpdateProject(project.id);

  const initialActiveTeam = useMemo(
    () => members.filter((m) => m.status === "ACTIVE").map((m) => m.user_id),
    [members],
  );
  const initialCoordinator = projectLeadUserIds[0] ?? "";

  const initialPhase = useMemo(
    () =>
      resolveCurrentPhase(
        project.current_stage,
        stageTasks.map((t) => ({ title: t.title, status: t.status })),
      ),
    [project.current_stage, stageTasks],
  );

  const initialPhaseDates = useMemo(() => {
    const ranges = emptyPhaseRanges();
    for (const phase of PHASES) {
      const stage = findStageTaskable(stageTasks, phase);
      if (!stage) continue;
      ranges[phase] = {
        start: calendarDateFromApi(stage.start_date),
        end: stage.end_date ? calendarDateFromApi(stage.end_date) : "",
      } satisfies PhaseDateRange;
    }
    return ranges;
  }, [stageTasks]);

  const initialValues = useMemo<Partial<ProjectWizardValues>>(() => {
    const lat = project.latitude ?? null;
    const lng = project.longitude ?? null;
    const distanceKm =
      lat != null && lng != null ? Math.round(distanceFromOfficeKm(lat, lng) * 10) / 10 : null;

    return {
      projectName: project.name ?? "",
      selectedClient: project.client?.id ?? null,
      mainType: toMainType(project.main_type),
      subType: project.sub_type ?? "",
      startDate: calendarDateFromApi(project.start_date),
      selectedPhase: initialPhase,
      phaseDates: initialPhaseDates,
      address: project.location ?? "",
      latitude: lat,
      longitude: lng,
      distanceKm,
      selectedTeam: initialActiveTeam,
      coordinator: initialCoordinator,
    };
  }, [
    project.name,
    project.client?.id,
    project.main_type,
    project.sub_type,
    project.start_date,
    project.location,
    project.latitude,
    project.longitude,
    initialPhase,
    initialPhaseDates,
    initialActiveTeam,
    initialCoordinator,
  ]);

  if (stagesLoading || membersLoading) {
    return (
      <div
        className="fixed inset-0 z-[300] flex items-center justify-center p-5 backdrop-blur-[3px]"
        style={{ background: "rgba(27,42,74,0.20)" }}
      >
        <div
          className="rounded-[20px] bg-white px-8 py-6 text-[13px] text-[var(--figma-gray500)]"
          style={{ boxShadow: "var(--neu-modal)" }}
        >
          Loading project details…
        </div>
      </div>
    );
  }

  const handleSave = async (values: ProjectWizardValues) => {
    if (isAuthDisabled()) {
      toast.error("Enable auth in .env.local to update projects on the server.");
      return;
    }

    if (!values.selectedClient) {
      toast.error("Please select a client");
      return;
    }

    const payload: UpdateProjectRequest = {
      name: values.projectName.trim(),
      main_type: values.mainType || null,
      sub_type: values.subType || null,
      start_date: values.startDate,
      ...(values.projectEndDate ? { end_date: values.projectEndDate } : {}),
      location: values.address.trim() || undefined,
      ...(values.latitude != null ? { latitude: values.latitude } : {}),
      ...(values.longitude != null ? { longitude: values.longitude } : {}),
      client: { id: values.selectedClient },
    };

    const membersChanged =
      !sameStringSet(values.selectedTeam, initialActiveTeam) ||
      values.coordinator !== initialCoordinator;

    try {
      await updateProject(payload, {
        clientId: values.selectedClient,
        selectedPhase: (values.selectedPhase ?? initialPhase) as ProjectPhase,
        initialPhase,
        phaseDates: values.phaseDates,
        existingStages: stageTasks,
        memberUserIds: values.selectedTeam,
        projectLeadUserId: values.coordinator || null,
        updateMembers,
        membersChanged,
      });

      await refetch();
      toast.success(`"${values.projectName.trim()}" updated`);
      onClose();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to update project");
    }
  };

  return (
    <ProjectWizardModal
      mode="edit"
      onClose={onClose}
      onSubmit={handleSave}
      initialValues={initialValues}
      initialClient={
        project.client
          ? {
              id: project.client.id,
              name: project.client.name,
              email: project.client.contact_email,
            }
          : null
      }
    />
  );
}
