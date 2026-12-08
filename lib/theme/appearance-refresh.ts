import type { AppAppearanceSettings } from "@/types/app-settings";

/**
 * Pure rules for when the org appearance (theme/branding) is re-fetched
 * (components/providers/user-preferences-provider.tsx).
 */

/** Background check for org-wide theme/branding changes (rare). */
export const APPEARANCE_POLL_MS = 10 * 60_000;
/** On returning to the tab, refetch only if the last fetch is older than this. */
export const APPEARANCE_STALE_ON_VISIBLE_MS = 5 * 60_000;
/** Timer drift allowance so a due refresh is not skipped for a whole tick. */
export const POLL_TOLERANCE_MS = 2_000;

/**
 * Background refresh is allowed only when the appearance editor is not
 * previewing a draft (paused), the tab is visible, no fetch is running and
 * the last fetch is old enough.
 */
export function shouldRefreshAppearance(input: {
  paused: boolean;
  hidden: boolean;
  inFlight: boolean;
  now: number;
  lastFetchedAt: number;
  minAgeMs: number;
}): boolean {
  if (input.paused || input.hidden || input.inFlight) return false;
  return input.now - input.lastFetchedAt >= input.minAgeMs;
}

export interface AppearanceBroadcast {
  appearance: AppAppearanceSettings;
  sourceTabId: string;
}

/**
 * Returns the appearance from another tab's broadcast, or null when the
 * message must be ignored (malformed, from this tab, or editor paused).
 */
export function appearanceFromBroadcast(
  data: unknown,
  ownTabId: string,
  paused: boolean,
): AppAppearanceSettings | null {
  if (paused || !data || typeof data !== "object") return null;
  const msg = data as Partial<AppearanceBroadcast>;
  if (!msg.appearance || typeof msg.appearance !== "object") return null;
  if (msg.sourceTabId === ownTabId) return null;
  return msg.appearance;
}
