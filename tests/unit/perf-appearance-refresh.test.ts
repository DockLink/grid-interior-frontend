import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  APPEARANCE_POLL_MS,
  APPEARANCE_STALE_ON_VISIBLE_MS,
  appearanceFromBroadcast,
  POLL_TOLERANCE_MS,
  shouldRefreshAppearance,
} from "../../lib/theme/appearance-refresh.ts";

const T0 = 1_700_000_000_000;
const base = {
  paused: false,
  hidden: false,
  inFlight: false,
  now: T0 + APPEARANCE_POLL_MS,
  lastFetchedAt: T0,
  minAgeMs: APPEARANCE_POLL_MS - POLL_TOLERANCE_MS,
};

describe("appearance refresh intervals", () => {
  it("polls every 10 min and refreshes on tab return only after 5 min", () => {
    assert.equal(APPEARANCE_POLL_MS, 600_000);
    assert.equal(APPEARANCE_STALE_ON_VISIBLE_MS, 300_000);
  });
});

describe("shouldRefreshAppearance", () => {
  it("refreshes on the 10-minute timer when visible and idle", () => {
    assert.equal(shouldRefreshAppearance(base), true);
  });

  it("never refreshes while the appearance editor is previewing a draft", () => {
    assert.equal(shouldRefreshAppearance({ ...base, paused: true }), false);
  });

  it("never refreshes while the tab is hidden", () => {
    assert.equal(shouldRefreshAppearance({ ...base, hidden: true }), false);
  });

  it("never stacks a second request while one is in flight", () => {
    assert.equal(shouldRefreshAppearance({ ...base, inFlight: true }), false);
  });

  it("alt-tab back within 5 min does not refetch", () => {
    assert.equal(
      shouldRefreshAppearance({
        ...base,
        now: T0 + 2 * 60_000,
        minAgeMs: APPEARANCE_STALE_ON_VISIBLE_MS,
      }),
      false,
    );
  });

  it("returning to the tab after 5+ min refetches", () => {
    assert.equal(
      shouldRefreshAppearance({
        ...base,
        now: T0 + APPEARANCE_STALE_ON_VISIBLE_MS,
        minAgeMs: APPEARANCE_STALE_ON_VISIBLE_MS,
      }),
      true,
    );
  });

  it("a visible hour makes at most 6 timer refreshes (was 120+)", () => {
    let last = T0;
    let calls = 0;
    for (let t = T0 + APPEARANCE_POLL_MS; t <= T0 + 3_600_000; t += APPEARANCE_POLL_MS) {
      if (shouldRefreshAppearance({ ...base, now: t, lastFetchedAt: last })) {
        calls += 1;
        last = t;
      }
    }
    assert.equal(calls, 6);
  });
});

describe("appearanceFromBroadcast (sync between open tabs)", () => {
  const appearance = { theme: "dark" } as never;

  it("applies a save broadcast from another tab", () => {
    assert.equal(
      appearanceFromBroadcast({ appearance, sourceTabId: "other" }, "me", false),
      appearance,
    );
  });

  it("ignores this tab's own broadcast", () => {
    assert.equal(appearanceFromBroadcast({ appearance, sourceTabId: "me" }, "me", false), null);
  });

  it("ignores broadcasts while the editor preview is paused", () => {
    assert.equal(
      appearanceFromBroadcast({ appearance, sourceTabId: "other" }, "me", true),
      null,
    );
  });

  it("ignores malformed messages", () => {
    assert.equal(appearanceFromBroadcast(null, "me", false), null);
    assert.equal(appearanceFromBroadcast("hello", "me", false), null);
    assert.equal(appearanceFromBroadcast({ sourceTabId: "other" }, "me", false), null);
    assert.equal(
      appearanceFromBroadcast({ appearance: "dark", sourceTabId: "other" }, "me", false),
      null,
    );
  });
});
