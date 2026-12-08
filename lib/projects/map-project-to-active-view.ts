import {
  formatProjectStartDate,
  mapProjectToOverviewView,
} from "@/lib/projects/map-project-overview";
import type { ActiveProjectView } from "@/types/project-hub";
import type { Project, ProjectMember } from "@/types/projects";
import type { Task } from "@/types/tasks";

type OverviewTaskInput = Pick<Task, "status"> &
  Partial<Pick<Task, "start_date" | "end_date" | "duration" | "durationHours" | "title">>;

/** Maps live Project API data to hub workspace ActiveProjectView. */
export function mapProjectToActiveView(
  project: Project,
  options: {
    members?: ProjectMember[];
    tasks?: OverviewTaskInput[];
    stages?: { title?: string | null; status?: string | null }[];
    endedAfterBoq?: boolean;
  } = {},
): ActiveProjectView {
  const overview = mapProjectToOverviewView(project, options);
  const activeMembers = (options.members ?? []).filter((m) => m.status === "ACTIVE");
  const createdAt = formatProjectStartDate(project.created_at);

  return {
    id: overview.id,
    name: overview.name,
    clientId: 0,
    clientName: overview.clientName,
    phase: overview.phase,
    phaseIndex: overview.phaseIndex,
    status: overview.status,
    progress: overview.progress,
    nextDeadline: overview.nextDeadline,
    teamIds: activeMembers.map((_, i) => i + 1),
    startDate: overview.startDate,
    createdAt: createdAt === "—" ? undefined : createdAt,
    endDate: overview.endDate,
    location: overview.location,
    distanceKm: overview.distanceKm,
    projectType: overview.projectType,
    tasksTotal: overview.tasksTotal,
    tasksDone: overview.tasksDone,
    daysActive: overview.daysActive,
    description: overview.description,
    activity: overview.activity,
  };
}
