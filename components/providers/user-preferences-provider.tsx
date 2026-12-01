"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import { useAuth } from "@/hooks/use-auth";
import { isAuthDisabled } from "@/lib/auth/dev-bypass";
import { authApiClient } from "@/lib/api/authenticated-client";
import {
  applyUserPreferences,
  clearAppliedUserPreferences,
  DEFAULT_APP_APPEARANCE,
  DEFAULT_USER_PREFERENCES,
  mergeAppAppearance,
  mergeEffectivePreferences,
  mergeUserPreferences,
} from "@/lib/theme/preferences";
import type { AppAppearanceSettings } from "@/types/app-settings";
import type { User, UserPreferences } from "@/types/users";

/** Background check for org-wide theme/branding changes (rare). */
const APPEARANCE_POLL_MS = 10 * 60_000;
/** On returning to the tab, refetch only if the last fetch is older than this. */
const APPEARANCE_STALE_ON_VISIBLE_MS = 5 * 60_000;
/** Timer drift allowance so a due refresh is not skipped for a whole tick. */
const POLL_TOLERANCE_MS = 2_000;
/** Same-browser tabs share saved appearance instantly through this channel. */
const APPEARANCE_CHANNEL = "grid:app-appearance";
/** Identifies this tab so it ignores its own broadcast. */
const TAB_ID =
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

type UserPreferencesContextValue = {
  preferences: UserPreferences;
  appAppearance: AppAppearanceSettings;
  setPreferences: (next: UserPreferences) => void;
  savePreferences: (patch: Partial<UserPreferences>) => Promise<UserPreferences>;
  saveAppAppearance: (patch: Partial<AppAppearanceSettings>) => Promise<AppAppearanceSettings>;
  refreshAppAppearance: () => Promise<AppAppearanceSettings>;
  pausePolling: () => void;
  resumePolling: () => void;
  isSaving: boolean;
  isSavingAppearance: boolean;
};

const UserPreferencesContext = createContext<UserPreferencesContextValue | null>(null);

function isTabHidden(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}

function openAppearanceChannel(): BroadcastChannel | null {
  if (typeof window === "undefined" || typeof BroadcastChannel === "undefined") return null;
  try {
    return new BroadcastChannel(APPEARANCE_CHANNEL);
  } catch {
    return null;
  }
}

export function UserPreferencesProvider({ children }: { children: ReactNode }) {
  const { user, isAuthenticated } = useAuth();
  const [appAppearance, setAppAppearance] = useState<AppAppearanceSettings>(DEFAULT_APP_APPEARANCE);
  const [preferences, setPreferencesState] = useState<UserPreferences>(DEFAULT_USER_PREFERENCES);
  const [isSaving, setIsSaving] = useState(false);
  const [isSavingAppearance, setIsSavingAppearance] = useState(false);
  const pollingPausedRef = useRef(false);

  const userId = user?.id ?? null;
  const storedPreferences = user?.preferences;
  // Latest stored personal preferences. Read through a ref so a token refresh
  // (which hands back a new — but identical — user object) never re-creates
  // callbacks or re-runs the appearance fetch.
  const storedPrefsRef = useRef(storedPreferences);
  useEffect(() => {
    storedPrefsRef.current = storedPreferences;
  });

  // Last saved/fetched org appearance, so preference changes can be re-applied
  // without a network call.
  const appearanceRef = useRef<AppAppearanceSettings>(DEFAULT_APP_APPEARANCE);
  const appearanceLoadedRef = useRef(false);
  const lastFetchedAtRef = useRef(0);
  const inFlightRef = useRef<Promise<AppAppearanceSettings> | null>(null);

  const pausePolling = useCallback(() => {
    pollingPausedRef.current = true;
  }, []);
  const resumePolling = useCallback(() => {
    pollingPausedRef.current = false;
  }, []);

  const applyEffective = useCallback(
    (appearance: AppAppearanceSettings, stored?: Partial<UserPreferences> | null) => {
      const effective = mergeEffectivePreferences(appearance, stored);
      appearanceRef.current = appearance;
      setAppAppearance(appearance);
      setPreferencesState(effective);
      applyUserPreferences(effective);
      return effective;
    },
    [],
  );

  /** Fetches and applies the org appearance. Concurrent callers share one request. */
  const refreshAppAppearance = useCallback(async () => {
    if (isAuthDisabled()) {
      const merged = mergeAppAppearance(DEFAULT_APP_APPEARANCE);
      applyEffective(merged, storedPrefsRef.current);
      return merged;
    }

    if (inFlightRef.current) return inFlightRef.current;

    const run = (async () => {
      const data = await authApiClient<AppAppearanceSettings>("/app-settings/appearance");
      const merged = mergeAppAppearance(data);
      lastFetchedAtRef.current = Date.now();
      appearanceLoadedRef.current = true;
      applyEffective(merged, storedPrefsRef.current);
      return merged;
    })();
    inFlightRef.current = run;
    try {
      return await run;
    } finally {
      if (inFlightRef.current === run) inFlightRef.current = null;
    }
  }, [applyEffective]);

  // Initial load — once per signed-in user (not on every token refresh).
  useEffect(() => {
    if (!isAuthenticated) {
      clearAppliedUserPreferences();
      setAppAppearance(DEFAULT_APP_APPEARANCE);
      setPreferencesState(DEFAULT_USER_PREFERENCES);
      appearanceRef.current = DEFAULT_APP_APPEARANCE;
      appearanceLoadedRef.current = false;
      lastFetchedAtRef.current = 0;
      return;
    }

    if (isAuthDisabled()) {
      applyEffective(DEFAULT_APP_APPEARANCE, storedPrefsRef.current);
      appearanceLoadedRef.current = true;
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const data = await authApiClient<AppAppearanceSettings>("/app-settings/appearance");
        if (cancelled) return;
        lastFetchedAtRef.current = Date.now();
        appearanceLoadedRef.current = true;
        applyEffective(mergeAppAppearance(data), storedPrefsRef.current);
      } catch {
        if (!cancelled) {
          appearanceLoadedRef.current = true;
          applyEffective(DEFAULT_APP_APPEARANCE, storedPrefsRef.current);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [isAuthenticated, userId, applyEffective]);

  // Personal preferences really changed (e.g. Settings save → refreshUser):
  // re-apply them over the cached appearance. No network call, and a token
  // refresh returning identical preferences is a no-op.
  const storedPrefsKey = JSON.stringify(storedPreferences ?? null);
  const prevStoredPrefsKeyRef = useRef(storedPrefsKey);
  useEffect(() => {
    if (prevStoredPrefsKeyRef.current === storedPrefsKey) return;
    prevStoredPrefsKeyRef.current = storedPrefsKey;
    // Before the first load finishes, that load applies the latest prefs itself.
    if (!isAuthenticated || !appearanceLoadedRef.current) return;
    applyEffective(appearanceRef.current, storedPrefsRef.current);
  }, [storedPrefsKey, isAuthenticated, applyEffective]);

  // Background refresh: slow timer while visible, catch-up when the tab comes
  // back after a while, instant sync from other tabs after a save. All paths
  // respect pausePolling (the appearance editor's live draft preview).
  useEffect(() => {
    if (!isAuthenticated || isAuthDisabled()) return;

    const refreshIfStale = (minAgeMs: number) => {
      if (pollingPausedRef.current || isTabHidden() || inFlightRef.current) return;
      if (Date.now() - lastFetchedAtRef.current < minAgeMs) return;
      void refreshAppAppearance().catch(() => undefined);
    };

    const intervalId = window.setInterval(() => {
      refreshIfStale(APPEARANCE_POLL_MS - POLL_TOLERANCE_MS);
    }, APPEARANCE_POLL_MS);

    const onVisibilityChange = () => {
      if (!isTabHidden()) refreshIfStale(APPEARANCE_STALE_ON_VISIBLE_MS);
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    const channel = openAppearanceChannel();
    if (channel) {
      channel.onmessage = (event: MessageEvent) => {
        if (pollingPausedRef.current) return;
        const data = event.data as
          | { appearance?: AppAppearanceSettings; sourceTabId?: string }
          | null;
        if (!data?.appearance || data.sourceTabId === TAB_ID) return;
        lastFetchedAtRef.current = Date.now();
        appearanceLoadedRef.current = true;
        applyEffective(mergeAppAppearance(data.appearance), storedPrefsRef.current);
      };
    }

    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      channel?.close();
    };
  }, [isAuthenticated, refreshAppAppearance, applyEffective]);

  const setPreferences = useCallback(
    (next: UserPreferences) => {
      setPreferencesState(next);
      applyUserPreferences(next);
    },
    [],
  );

  const savePreferences = useCallback(
    async (patch: Partial<UserPreferences>) => {
      setIsSaving(true);
      try {
        const updatedUser = await authApiClient<User>("/auth/me/preferences", {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
        const personal = mergeUserPreferences(updatedUser.preferences);
        const effective = applyEffective(appAppearance, personal);
        return effective;
      } finally {
        setIsSaving(false);
      }
    },
    [appAppearance, applyEffective],
  );

  const saveAppAppearance = useCallback(
    async (patch: Partial<AppAppearanceSettings>) => {
      setIsSavingAppearance(true);
      try {
        const updated = await authApiClient<AppAppearanceSettings>("/app-settings/appearance", {
          method: "PATCH",
          body: JSON.stringify(patch),
        });
        const merged = mergeAppAppearance(updated);
        lastFetchedAtRef.current = Date.now();
        appearanceLoadedRef.current = true;
        applyEffective(merged, storedPrefsRef.current);
        // Let this browser's other open tabs pick it up immediately.
        const channel = openAppearanceChannel();
        if (channel) {
          try {
            channel.postMessage({ appearance: merged, sourceTabId: TAB_ID });
          } catch {
            /* non-critical */
          } finally {
            channel.close();
          }
        }
        return merged;
      } finally {
        setIsSavingAppearance(false);
      }
    },
    [applyEffective],
  );

  const value = useMemo(
    () => ({
      preferences,
      appAppearance,
      setPreferences,
      savePreferences,
      saveAppAppearance,
      refreshAppAppearance,
      pausePolling,
      resumePolling,
      isSaving,
      isSavingAppearance,
    }),
    [
      preferences,
      appAppearance,
      setPreferences,
      savePreferences,
      saveAppAppearance,
      refreshAppAppearance,
      pausePolling,
      resumePolling,
      isSaving,
      isSavingAppearance,
    ],
  );

  return (
    <UserPreferencesContext.Provider value={value}>{children}</UserPreferencesContext.Provider>
  );
}

export function useUserPreferences() {
  const ctx = useContext(UserPreferencesContext);
  if (!ctx) {
    throw new Error("useUserPreferences must be used within UserPreferencesProvider");
  }
  return ctx;
}
