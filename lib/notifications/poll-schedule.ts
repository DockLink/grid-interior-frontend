import type { AppNotification } from "@/types/notifications";

/**
 * Pure scheduling / merging rules for the notifications poller
 * (hooks/use-notifications.tsx). Kept free of React and network code so it
 * can be unit tested directly.
 */

/** Hold / access / file / share-link items — these drive the review toasts. */
export const FAST_POLL_MS = 60_000;
/** Deadline alerts + follow-up reminders — date-based, minutes of delay are fine. */
export const SLOW_POLL_MS = 5 * 60_000;
/** Timer drift allowance so a group due "almost now" is not skipped for a whole tick. */
export const POLL_TOLERANCE_MS = 2_000;
/** Matches useMyTasks / useMyReminders staleTime so the shared cache is reused. */
export const SHARED_CACHE_STALE_MS = 30_000;
/** A forced refresh within this window of the previous one (same change) is redundant. */
export const FORCED_DEDUPE_MS = 2_000;

/** Which notification groups should be fetched on this poll. */
export function dueGroups(input: {
  now: number;
  lastFastAt: number;
  lastSlowAt: number;
  force: boolean;
}): { runFast: boolean; runSlow: boolean } {
  const { now, lastFastAt, lastSlowAt, force } = input;
  return {
    runFast: force || now - lastFastAt >= FAST_POLL_MS - POLL_TOLERANCE_MS,
    runSlow: force || now - lastSlowAt >= SLOW_POLL_MS - POLL_TOLERANCE_MS,
  };
}

/**
 * A forced refresh is skipped only when it would repeat the previous forced
 * refresh for the SAME state: no approve/reject (or scope change) happened
 * since that refresh started, and it finished moments ago.
 */
export function shouldSkipForcedRefresh(input: {
  now: number;
  lastForcedAt: number;
  lastForcedSeq: number;
  currentSeq: number;
}): boolean {
  return (
    input.lastForcedSeq === input.currentSeq &&
    input.now - input.lastForcedAt < FORCED_DEDUPE_MS
  );
}

/** Follow-up reminders first (API order), then everything else newest first. */
export function orderNotifications(items: AppNotification[]): AppNotification[] {
  const reminders = items.filter((n) => n.type === "follow_up_reminder");
  const rest = items.filter((n) => n.type !== "follow_up_reminder");
  rest.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  return [...reminders, ...rest];
}

/** Content signature: equal signatures mean publishing would change nothing. */
export function notificationsSignature(items: AppNotification[]): string {
  return JSON.stringify(items);
}
