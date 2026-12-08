import type { ProjectsQueryParams } from "@/types/projects";
import type { TaskableType, TasksQueryParams } from "@/types/tasks";

/**
 * Centralised React Query key factory.
 * Using structured keys lets us invalidate whole subtrees:
 *   queryClient.invalidateQueries({ queryKey: queryKeys.projects.all })
 * will bust the list AND every detail entry.
 */
export const queryKeys = {
  projects: {
    all: ["projects"] as const,
    // `page` defaults to 1 so `{ limit: 100 }` and `{ page: 1, limit: 100 }`
    // share one cache entry (the API treats a missing page as page 1).
    list: (params: ProjectsQueryParams) =>
      ["projects", "list", { ...params, page: params.page ?? 1 }] as const,
    detail: (id: string) => ["projects", "detail", id] as const,
    members: (id: string) => ["projects", "members", id] as const,
    taskables: (
      projectId: string,
      type?: TaskableType,
      opts?: { limit?: number; depth?: number }
    ) =>
      ["projects", "taskables", projectId, type, opts?.limit ?? null, opts?.depth ?? null] as const,
  },
  tasks: {
    all: ["tasks"] as const,
    list: (params: TasksQueryParams) => ["tasks", "list", params] as const,
    detail: (id: string) => ["tasks", "detail", id] as const,
    assignees: (id: string) => ["tasks", "assignees", id] as const,
    batchAssignees: (ids: string[]) => ["tasks", "batchAssignees", ...ids.slice().sort()] as const,
    my: (userId: string) => ["tasks", "my", userId] as const,
    projectAssignee: (projectId: string, userId: string) =>
      ["tasks", "projectAssignee", projectId, userId] as const,
    todays: (scope: string, userId: string, ledProjectIds: string[]) =>
      ["tasks", "todays", scope, userId, ...ledProjectIds.slice().sort()] as const,
    /** Open TASKs (limit 200) + batch assignees, shared by Today's Tasks and Team. */
    openWithAssignees: () => ["tasks", "openWithAssignees", 200] as const,
  },
  files: {
    all: ["files"] as const,
    tree: (projectId: string) => ["files", "tree", projectId] as const,
    folder: (projectId: string, folderPath: string) =>
      ["files", "folder", projectId, folderPath] as const,
    recent: (projectId: string, limit?: number) =>
      ["files", "recent", projectId, limit ?? null] as const,
    recentGlobal: (projectIdsKey: string) => ["files", "recentGlobal", projectIdsKey] as const,
    /** Presigned download URL for one file (cached until shortly before expiry). */
    downloadUrl: (fileId: string) => ["files", "downloadUrl", fileId] as const,
  },
  minutes: {
    all: ["minutes"] as const,
    project: (projectId: string) => ["minutes", "project", projectId] as const,
  },
  notifications: {
    all: ["notifications"] as const,
  },
  users: {
    all: ["users"] as const,
    list: (params: object) => ["users", "list", params] as const,
  },
  team: {
    all: ["team"] as const,
    /** Aggregated project + open-task counts for Team Directory cards. */
    directoryStats: () => ["team", "directoryStats"] as const,
  },
  holdRequests: {
    all: ["holdRequests"] as const,
    list: (params: object) => ["holdRequests", "list", params] as const,
    project: (projectId: string) => ["holdRequests", "project", projectId] as const,
  },
  accessRequests: {
    all: ["accessRequests"] as const,
    list: (params: object) => ["accessRequests", "list", params] as const,
  },
  clients: {
    all: ["clients"] as const,
    list: (params: object) => ["clients", "list", params] as const,
    detail: (id: string) => ["clients", "detail", id] as const,
    commLog: (id: string) => ["clients", "commLog", id] as const,
    pipeline: () => ["clients", "pipeline"] as const,
    myReminders: () => ["clients", "myReminders"] as const,
    projects: (id: string) => ["clients", "projects", id] as const,
    documents: (id: string) => ["clients", "documents", id] as const,
  },
  suppliers: {
    all: ["suppliers"] as const,
    list: (params: object) => ["suppliers", "list", params] as const,
    detail: (id: string) => ["suppliers", "detail", id] as const,
    linkedProjects: (id: string) => ["suppliers", "linkedProjects", id] as const,
    orders: (id: string) => ["suppliers", "orders", id] as const,
    payments: (id: string) => ["suppliers", "payments", id] as const,
  },
  subVendors: {
    all: ["subVendors"] as const,
    list: (params: object) => ["subVendors", "list", params] as const,
    detail: (id: string) => ["subVendors", "detail", id] as const,
    history: (id: string) => ["subVendors", "history", id] as const,
    payments: (id: string) => ["subVendors", "payments", id] as const,
    projects: (id: string) => ["subVendors", "projects", id] as const,
    linkedProjects: (id: string) => ["subVendors", "linkedProjects", id] as const,
  },
  vendorTasks: {
    all: ["vendorTasks"] as const,
    list: (params: object) => ["vendorTasks", "list", params] as const,
  },
  projectLinks: {
    detail: (projectId: string) => ["projectLinks", projectId] as const,
    /** Raw API response; under the detail prefix so link invalidations cover it. */
    raw: (projectId: string) => ["projectLinks", projectId, "raw"] as const,
  },
  boq: {
    all: ["boq"] as const,
    project: (projectId: string) => ["boq", "project", projectId] as const,
    summary: (projectId: string) => ["boq", "summary", projectId] as const,
  },
  consultation: {
    all: ["consultation"] as const,
    project: (projectId: string) => ["consultation", "project", projectId] as const,
    questionnaire: (projectId: string) =>
      ["consultation", "questionnaire", projectId] as const,
  },
  execution: {
    all: ["execution"] as const,
    stages: (projectId: string) => ["execution", "stages", projectId] as const,
    site: (projectId: string) => ["execution", "site", projectId] as const,
    endedAfterBoq: (projectId: string) =>
      ["execution", "endedAfterBoq", projectId] as const,
  },
  detail: {
    all: ["detail"] as const,
    categories: (projectId: string) => ["detail", "categories", projectId] as const,
    directorOverview: () => ["detail", "directorOverview"] as const,
  },
  concept: {
    all: ["concept"] as const,
    project: (projectId: string) => ["concept", "project", projectId] as const,
  },
  threed: {
    all: ["threed"] as const,
    confirmation: (projectId: string) => ["threed", "confirmation", projectId] as const,
  },
  audit: {
    all: ["audit"] as const,
    actor: (actorId: string) => ["audit", "actor", actorId] as const,
  },
  portal: {
    all: ["portal"] as const,
    byToken: (token: string) => ["portal", "token", token] as const,
  },
} as const;
