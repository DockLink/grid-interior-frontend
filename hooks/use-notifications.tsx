"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

import { AccessRequestToast } from "@/components/notifications/access-request-toast";
import { HoldRequestToast } from "@/components/notifications/hold-request-toast";
import { useAuth } from "@/hooks/use-auth";
import { fetchMyReminders } from "@/hooks/use-my-reminders";
import { fetchMyTasksData } from "@/hooks/use-my-tasks";
import type { ProcessHoldRequestPayload } from "@/hooks/use-project-hold-requests";
import { authApiClient } from "@/lib/api/authenticated-client";
import {
  mapAccessRequestsList,
  toReviewAccessRequestBody,
} from "@/lib/access-requests/map-access-request";
import { isAuthDisabled } from "@/lib/auth/dev-bypass";
import { toProcessHoldRequestBody, mapHoldRequestsList } from "@/lib/hold-requests/map-hold-request";
import { accessRequestToNotification } from "@/lib/notifications/access-request-map";
import { mapAssignedTasksToDeadlineNotifications } from "@/lib/notifications/deadline-map";
import { fileVersionToNotification } from "@/lib/notifications/file-version-map";
import { mapFileVersionEventsList } from "@/lib/notifications/map-file-version-event";
import { shareLinkToNotification } from "@/lib/notifications/share-link-map";
import { holdRequestToNotification } from "@/lib/notifications/map";
import { reminderToNotification } from "@/lib/notifications/reminder-map";
import { toSidebarRole } from "@/lib/navigation/sidebar-role";
import { toProjectsQueryString } from "@/lib/projects/query-string";
import { queryKeys } from "@/lib/query/keys";
import { NAV_ROUTES, projectTabRoute } from "@/types/navigation";
import type { HoldRequestsListResponse } from "@/types/hold-requests";
import type {
  AppNotification,
  ShareLinksListResponse,
} from "@/types/notifications";
import type { ProjectsListResponse } from "@/types/projects";
import { PROJECT_LEAD_ROLE } from "@/types/projects";
import type { ReviewAccessRequestPayload } from "@/types/access-requests";

/** Hold / access / file / share-link items — these drive the review toasts. */
const FAST_POLL_MS = 60_000;
/** Deadline alerts + follow-up reminders — date-based, minutes of delay are fine. */
const SLOW_POLL_MS = 5 * 60_000;
/** Timer drift allowance so a group due "almost now" is not skipped for a whole tick. */
const POLL_TOLERANCE_MS = 2_000;
/** Matches useMyTasks / useMyReminders staleTime so the shared cache is reused. */
const SHARED_CACHE_STALE_MS = 30_000;
/** A forced refresh within this window of the previous one is redundant. */
const FORCED_DEDUPE_MS = 2_000;

interface NotificationsContextValue {
  notifications: AppNotification[];
  unreadCount: number;
  isLoading: boolean;
  canReviewHolds: boolean;
  canReviewAccess: boolean;
  refetch: () => Promise<void>;
  processHoldRequest: (payload: ProcessHoldRequestPayload) => Promise<void>;
  processAccessRequest: (payload: ReviewAccessRequestPayload) => Promise<void>;
  markAllRead: () => void;
  markRead: (key: string) => void;
  isUnread: (key: string) => boolean;
}

const NotificationsContext = createContext<NotificationsContextValue>({
  notifications: [],
  unreadCount: 0,
  isLoading: false,
  canReviewHolds: false,
  canReviewAccess: false,
  refetch: async () => {},
  processHoldRequest: async () => {},
  processAccessRequest: async () => {},
  markAllRead: () => {},
  markRead: () => {},
  isUnread: () => false,
});

function readStorage(key: string): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as string[]) : [];
  } catch {
    return [];
  }
}

function writeStorage(key: string, values: string[]) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(values));
  } catch {
    /* ignore quota errors */
  }
}

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { user, primaryRole, isAuthenticated } = useAuth();

  const sidebarRole = primaryRole ? toSidebarRole(primaryRole) : null;
  const canReviewHolds = primaryRole === "SUPER_ADMIN";
  const isOrgAdmin = sidebarRole === "admin" || sidebarRole === "superadmin";
  const userId = user?.id ?? null;

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  // Start in the loading state so screens show a skeleton (not "empty") while
  // the first fetch waits for the led-projects lookup.
  const [isLoading, setIsLoading] = useState(() => !isAuthDisabled());
  const [readKeys, setReadKeys] = useState<Set<string>>(new Set());
  const [ledProjectIds, setLedProjectIds] = useState<Set<string>>(new Set());
  // True once we know which projects this user leads, so the first fetch uses
  // the correct access-request scope (avoids a double fetch on page load).
  const [ledReady, setLedReady] = useState(false);

  const canReviewAccess = isOrgAdmin || ledProjectIds.size > 0;

  const readStorageKey = userId ? `notif:read:${userId}` : null;
  const toastedStorageKey = userId ? `notif:toasted:${userId}` : null;

  const toastedRef = useRef<Set<string> | null>(null);
  // Background polls must not flip isLoading — the dashboard treats that as a
  // full-page skeleton remount (looks like an automatic refresh).
  const hasLoadedRef = useRef(false);
  // In-flight guard: a slow backend must never stack overlapping polls.
  const inFlightRef = useRef<Promise<void> | null>(null);
  // Collapses back-to-back forced refreshes for the SAME change (approve →
  // provider refresh → dashboard refetch). Every approve/reject bumps the
  // review sequence, so a later review always gets its own fresh fetch.
  const lastForcedAtRef = useRef(0);
  const reviewSeqRef = useRef(0);
  const lastForcedSeqRef = useRef(-1);
  // Per-group freshness + last good results, merged into one list.
  const lastFastAtRef = useRef(0);
  const lastSlowAtRef = useRef(0);
  const fastItemsRef = useRef<AppNotification[]>([]);
  const deadlineItemsRef = useRef<AppNotification[]>([]);
  const reminderItemsRef = useRef<AppNotification[]>([]);
  const lastSignatureRef = useRef<string | null>(null);

  useEffect(() => {
    setReadKeys(readStorageKey ? new Set(readStorage(readStorageKey)) : new Set());
  }, [readStorageKey]);

  // Projects this user leads (PRU) — used to scope access-request review.
  useEffect(() => {
    if (isAuthDisabled() || !isAuthenticated || !userId || isOrgAdmin) {
      setLedProjectIds(new Set());
      setLedReady(true);
      return;
    }
    let cancelled = false;
    setLedReady(false);
    void (async () => {
      try {
        const qs = toProjectsQueryString({
          page: 1,
          limit: 100,
          status: "ACTIVE",
          as_member: true,
          as_member_role: PROJECT_LEAD_ROLE,
        });
        const res = await authApiClient<ProjectsListResponse>(`/projects${qs}`);
        if (cancelled) return;
        const next = new Set(res.data.map((p) => p.id));
        setLedProjectIds((prev) => {
          if (prev.size === next.size && [...next].every((id) => prev.has(id))) {
            return prev;
          }
          return next;
        });
      } catch {
        if (!cancelled) setLedProjectIds(new Set());
      } finally {
        if (!cancelled) setLedReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, userId, isOrgAdmin]);

  // Forward-declared so the review actions can force a refresh.
  const forceRefreshRef = useRef<() => Promise<void>>(async () => {});

  const processHoldRequest = useCallback(async (payload: ProcessHoldRequestPayload) => {
    if (primaryRole !== "SUPER_ADMIN") {
      throw new Error("Only a Super Admin can review hold requests");
    }
    await authApiClient("/taskable-hold-requests/process", {
      method: "POST",
      body: JSON.stringify(toProcessHoldRequestBody(payload)),
    });
    reviewSeqRef.current += 1;
    await forceRefreshRef.current();
  }, [primaryRole]);

  const processAccessRequest = useCallback(async (payload: ReviewAccessRequestPayload) => {
    await authApiClient("/access-requests/review", {
      method: "POST",
      body: JSON.stringify(toReviewAccessRequestBody(payload)),
    });
    reviewSeqRef.current += 1;
    await forceRefreshRef.current();
  }, []);

  const fireHoldToast = useCallback(
    (n: AppNotification) => {
      if (n.type !== "hold_request") return;
      toast.custom(
        (t) => (
          <HoldRequestToast
            notification={n}
            onProcess={processHoldRequest}
            onView={() => {
              if (n.projectId) router.push(projectTabRoute(n.projectId, "hold-requests"));
              else router.push("/notifications");
              toast.dismiss(t);
            }}
            onClose={() => toast.dismiss(t)}
          />
        ),
        { duration: Infinity }
      );
    },
    [processHoldRequest, router]
  );

  const fireAccessToast = useCallback(
    (n: AppNotification) => {
      if (n.type !== "access_request") return;
      toast.custom(
        (t) => (
          <AccessRequestToast
            notification={n}
            onReview={processAccessRequest}
            onView={() => {
              router.push(NAV_ROUTES.accessRequests);
              toast.dismiss(t);
            }}
            onClose={() => toast.dismiss(t)}
          />
        ),
        { duration: Infinity }
      );
    },
    [processAccessRequest, router]
  );

  // Latest role/scope values, read by the poller at call time so changes in
  // them never tear down and restart the polling interval.
  const scopeRef = useRef({
    isAuthenticated,
    userId,
    sidebarRole,
    canReviewHolds,
    canReviewAccess,
    isOrgAdmin,
    ledProjectIds,
    toastedStorageKey,
    fireHoldToast,
    fireAccessToast,
  });
  useEffect(() => {
    scopeRef.current = {
      isAuthenticated,
      userId,
      sidebarRole,
      canReviewHolds,
      canReviewAccess,
      isOrgAdmin,
      ledProjectIds,
      toastedStorageKey,
      fireHoldToast,
      fireAccessToast,
    };
  });

  /** Hold / access / file-version / share-link items (drive the review toasts). */
  const fetchFastGroup = useCallback(async (): Promise<AppNotification[]> => {
    const { userId: uid, sidebarRole: role, canReviewHolds: reviewHolds, canReviewAccess: reviewAccess, isOrgAdmin: orgAdmin, ledProjectIds: ledIds } =
      scopeRef.current;
    if (!uid) return [];

    const holdsPromise = (async (): Promise<AppNotification[]> => {
      // Hold requests. TEAM_LEAD must not see them. The API list is empty for
      // that role; do not pull their own requests back with requested_by_id.
      if (role === "lead") return [];
      const holdQs = new URLSearchParams({ page: "1", limit: "50" });
      if (!reviewHolds && role !== "admin") {
        holdQs.set("requested_by_id", uid);
      }
      try {
        const holdRes = await authApiClient<HoldRequestsListResponse>(
          `/taskable-hold-requests?${holdQs}`
        );
        return mapHoldRequestsList(holdRes).map((r) => holdRequestToNotification(r, reviewHolds));
      } catch {
        return []; /* non-critical */
      }
    })();

    const accessPromise = (async (): Promise<AppNotification[]> => {
      // Access requests — reviewers see pending; members see their own history.
      const accessQs = new URLSearchParams({ page: "1", limit: "50" });
      if (reviewAccess) {
        accessQs.set("status", "PENDING");
      } else {
        accessQs.set("requested_by_id", uid);
      }
      try {
        const accessRes = await authApiClient<unknown>(`/access-requests?${accessQs}`);
        let items = mapAccessRequestsList(accessRes);
        if (!orgAdmin && ledIds.size > 0) {
          items = items.filter((r) => ledIds.has(r.projectId));
        } else if (!orgAdmin && !reviewAccess) {
          // member's own requests only (already filtered by requested_by_id)
        } else if (!orgAdmin) {
          items = [];
        }
        return items.map((r) =>
          accessRequestToNotification(r, reviewAccess && r.status === "PENDING")
        );
      } catch {
        return []; /* non-critical */
      }
    })();

    // File version events — every team member sees replacement activity for
    // the projects they belong to (admins see all). Non-actionable feed items.
    const filesPromise = (async (): Promise<AppNotification[]> => {
      try {
        const fileRes = await authApiClient<unknown>(`/file-notifications`);
        return mapFileVersionEventsList(fileRes).map(fileVersionToNotification);
      } catch {
        return []; /* non-critical */
      }
    })();

    // Share-link activity — admins/super-admins are notified whenever anyone
    // generates a shareable link. Backend enforces the role gate too.
    const sharePromise = (async (): Promise<AppNotification[]> => {
      if (!orgAdmin) return [];
      try {
        const shareRes = await authApiClient<ShareLinksListResponse>(`/share-link-notifications`);
        return (shareRes.data ?? []).map(shareLinkToNotification);
      } catch {
        return []; /* non-critical */
      }
    })();

    const groups = await Promise.all([holdsPromise, accessPromise, filesPromise, sharePromise]);
    return groups.flat();
  }, []);

  /**
   * Deadline alerts + follow-up reminders. Read through the same React Query
   * keys as `useMyTasks` / `useMyReminders`, so the dashboard and this
   * provider share one cache entry (and concurrent requests are de-duplicated).
   * On failure the last good items are kept.
   */
  const fetchSlowGroup = useCallback(
    async (force: boolean) => {
      const uid = scopeRef.current.userId;
      if (!uid) return;
      const staleTime = force ? 0 : SHARED_CACHE_STALE_MS;

      await Promise.all([
        (async () => {
          try {
            const data = await queryClient.fetchQuery({
              queryKey: queryKeys.tasks.my(uid),
              queryFn: fetchMyTasksData,
              staleTime,
            });
            deadlineItemsRef.current = mapAssignedTasksToDeadlineNotifications(
              data.tasks,
              data.assigneeMap,
              data.projectNameMap,
              uid,
            );
          } catch {
            /* non-critical — keep last good deadline items */
          }
        })(),
        (async () => {
          try {
            const reminders = await queryClient.fetchQuery({
              queryKey: queryKeys.clients.myReminders(),
              queryFn: fetchMyReminders,
              staleTime,
            });
            reminderItemsRef.current = reminders.map(reminderToNotification);
          } catch {
            /* non-critical — keep last good reminders */
          }
        })(),
      ]);
    },
    [queryClient],
  );

  /** Runs whichever groups are due (or both when forced) and publishes the merged list. */
  const runPoll = useCallback(
    async (force: boolean) => {
      const scope = scopeRef.current;
      if (isAuthDisabled() || !scope.isAuthenticated || !scope.userId) return;

      const now = Date.now();
      const runFast = force || now - lastFastAtRef.current >= FAST_POLL_MS - POLL_TOLERANCE_MS;
      const runSlow = force || now - lastSlowAtRef.current >= SLOW_POLL_MS - POLL_TOLERANCE_MS;
      if (!runFast && !runSlow) return;

      const isInitialLoad = !hasLoadedRef.current;
      if (isInitialLoad) setIsLoading(true);
      try {
        await Promise.all([
          runFast
            ? fetchFastGroup().then((items) => {
                fastItemsRef.current = items;
                lastFastAtRef.current = Date.now();
              })
            : Promise.resolve(),
          runSlow
            ? fetchSlowGroup(force).then(() => {
                lastSlowAtRef.current = Date.now();
              })
            : Promise.resolve(),
        ]);

        // The user may have changed (logout / switch) while we were fetching.
        if (scopeRef.current.userId !== scope.userId) return;

        const mapped: AppNotification[] = [
          ...fastItemsRef.current,
          ...deadlineItemsRef.current,
          ...reminderItemsRef.current,
        ];

        const reminders = mapped.filter((n) => n.type === "follow_up_reminder");
        const rest = mapped.filter((n) => n.type !== "follow_up_reminder");
        rest.sort(
          (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
        const next = [...reminders, ...rest];

        // Only publish when something actually changed, so a quiet poll does
        // not re-render every context consumer.
        const signature = JSON.stringify(next);
        if (signature !== lastSignatureRef.current) {
          lastSignatureRef.current = signature;
          setNotifications(next);
        }
        hasLoadedRef.current = true;

        // Toast newly-arrived actionable items for reviewers.
        const {
          canReviewHolds: reviewHolds,
          canReviewAccess: reviewAccess,
          toastedStorageKey: toastKey,
          fireHoldToast: holdToast,
          fireAccessToast: accessToast,
        } = scopeRef.current;
        if ((reviewHolds || reviewAccess) && toastKey) {
          const actionable = mapped.filter((n) => n.actionable);
          const pendingKeys = actionable.map((n) => n.key);

          if (toastedRef.current === null) {
            const stored = readStorage(toastKey);
            if (stored.length === 0) {
              toastedRef.current = new Set(pendingKeys);
              writeStorage(toastKey, pendingKeys);
            } else {
              toastedRef.current = new Set(stored);
            }
          }

          const seen = toastedRef.current;
          const fresh = pendingKeys.filter((key) => !seen.has(key));
          for (const key of fresh) {
            const n = mapped.find((m) => m.key === key);
            if (!n) continue;
            if (n.type === "hold_request") holdToast(n);
            else if (n.type === "access_request") accessToast(n);
            seen.add(key);
          }
          if (fresh.length) writeStorage(toastKey, [...seen]);
        }
      } catch {
        /* keep last good state */
      } finally {
        if (isInitialLoad) setIsLoading(false);
      }
    },
    [fetchFastGroup, fetchSlowGroup],
  );

  /**
   * Single entry point. A background tick is skipped while another poll is in
   * flight; a forced refresh (after approve/reject or a manual refetch) waits
   * for it and then fetches both groups fresh.
   */
  const fetchNotifications = useCallback(
    async (force = false) => {
      if (
        force &&
        lastForcedSeqRef.current === reviewSeqRef.current &&
        Date.now() - lastForcedAtRef.current < FORCED_DEDUPE_MS
      ) {
        return;
      }
      if (inFlightRef.current) {
        if (!force) return;
        await inFlightRef.current.catch(() => undefined);
      }
      // Sequence at the moment this fetch starts: its data reflects every
      // review completed before now.
      const seqAtStart = reviewSeqRef.current;
      const run = runPoll(force);
      inFlightRef.current = run;
      try {
        await run;
        if (force) {
          lastForcedAtRef.current = Date.now();
          lastForcedSeqRef.current = seqAtStart;
        }
      } finally {
        if (inFlightRef.current === run) inFlightRef.current = null;
      }
    },
    [runPoll],
  );

  const refetch = useCallback(() => fetchNotifications(true), [fetchNotifications]);

  useEffect(() => {
    forceRefreshRef.current = refetch;
  }, [refetch]);

  // Reset per-user state when the signed-in user changes.
  useEffect(() => {
    toastedRef.current = null;
    hasLoadedRef.current = false;
    lastFastAtRef.current = 0;
    lastSlowAtRef.current = 0;
    fastItemsRef.current = [];
    deadlineItemsRef.current = [];
    reminderItemsRef.current = [];
    lastSignatureRef.current = null;
    lastForcedAtRef.current = 0;
    lastForcedSeqRef.current = -1;
  }, [userId]);

  // Polling: only depends on who is signed in. Paused while the tab is hidden;
  // catches up immediately when the tab becomes visible again.
  useEffect(() => {
    if (isAuthDisabled() || !isAuthenticated || !userId) {
      setNotifications([]);
      setIsLoading(false);
      hasLoadedRef.current = false;
      lastSignatureRef.current = null;
      return;
    }
    if (!ledReady) return;

    const isHidden = () =>
      typeof document !== "undefined" && document.visibilityState === "hidden";

    void fetchNotifications();
    const interval = setInterval(() => {
      if (isHidden()) return;
      void fetchNotifications();
    }, FAST_POLL_MS);

    const onVisibilityChange = () => {
      if (!isHidden()) void fetchNotifications();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [isAuthenticated, userId, ledReady, fetchNotifications]);

  // If the review scope changes after the first load (e.g. role refreshed or
  // led projects changed), refresh once — without restarting the interval.
  const scopeKey = `${sidebarRole}|${canReviewHolds}|${canReviewAccess}|${isOrgAdmin}|${[...ledProjectIds].sort().join(",")}`;
  const prevScopeKeyRef = useRef(scopeKey);
  useEffect(() => {
    if (prevScopeKeyRef.current === scopeKey) return;
    prevScopeKeyRef.current = scopeKey;
    if (!hasLoadedRef.current || !ledReady) return;
    reviewSeqRef.current += 1; // new scope → must not be deduped
    void fetchNotifications(true);
  }, [scopeKey, ledReady, fetchNotifications]);

  const persistRead = useCallback(
    (next: Set<string>) => {
      setReadKeys(new Set(next));
      if (readStorageKey) writeStorage(readStorageKey, [...next]);
    },
    [readStorageKey]
  );

  const markAllRead = useCallback(() => {
    const next = new Set(readKeys);
    for (const n of notifications) next.add(n.key);
    persistRead(next);
  }, [notifications, readKeys, persistRead]);

  const markRead = useCallback(
    (key: string) => {
      const next = new Set(readKeys);
      next.add(key);
      persistRead(next);
    },
    [readKeys, persistRead]
  );

  const unreadCount = useMemo(
    () => notifications.filter((n) => !readKeys.has(n.key)).length,
    [notifications, readKeys]
  );

  const isUnread = useCallback((key: string) => !readKeys.has(key), [readKeys]);

  const value = useMemo<NotificationsContextValue>(
    () => ({
      notifications,
      unreadCount,
      isLoading,
      canReviewHolds,
      canReviewAccess,
      refetch,
      processHoldRequest,
      processAccessRequest,
      markAllRead,
      markRead,
      isUnread,
    }),
    [
      notifications,
      unreadCount,
      isLoading,
      canReviewHolds,
      canReviewAccess,
      refetch,
      processHoldRequest,
      processAccessRequest,
      markAllRead,
      markRead,
      isUnread,
    ]
  );

  return (
    <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>
  );
}

export function useNotifications() {
  return useContext(NotificationsContext);
}

/** @deprecated Use canReviewHolds from context */
export function useCanReviewNotifications() {
  const { canReviewHolds } = useNotifications();
  return canReviewHolds;
}
