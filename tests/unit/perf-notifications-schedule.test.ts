import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  dueGroups,
  FAST_POLL_MS,
  FORCED_DEDUPE_MS,
  notificationsSignature,
  orderNotifications,
  shouldSkipForcedRefresh,
  SLOW_POLL_MS,
} from "../../lib/notifications/poll-schedule.ts";
import type { AppNotification } from "../../types/notifications.ts";

const T0 = 1_700_000_000_000;

function notif(partial: Partial<AppNotification> & { key: string; type: string }): AppNotification {
  return {
    id: partial.key,
    title: "t",
    body: "b",
    requesterName: "r",
    createdAt: "2026-01-01T00:00:00.000Z",
    actionable: false,
    ...partial,
  } as AppNotification;
}

describe("notifications poll intervals", () => {
  it("uses 60 s for review items and 5 min for deadlines/reminders", () => {
    assert.equal(FAST_POLL_MS, 60_000);
    assert.equal(SLOW_POLL_MS, 300_000);
  });

  it("fetches both groups on the first poll", () => {
    assert.deepEqual(dueGroups({ now: T0, lastFastAt: 0, lastSlowAt: 0, force: false }), {
      runFast: true,
      runSlow: true,
    });
  });

  it("fetches nothing when both groups are fresh", () => {
    assert.deepEqual(
      dueGroups({ now: T0 + 30_000, lastFastAt: T0, lastSlowAt: T0, force: false }),
      { runFast: false, runSlow: false },
    );
  });

  it("tolerates timer drift: a tick slightly early still runs the fast group", () => {
    const r = dueGroups({ now: T0 + 59_000, lastFastAt: T0, lastSlowAt: T0, force: false });
    assert.equal(r.runFast, true);
    assert.equal(r.runSlow, false);
  });

  it("runs the slow group only after ~5 minutes", () => {
    assert.equal(
      dueGroups({ now: T0 + 4 * 60_000, lastFastAt: T0, lastSlowAt: T0, force: false }).runSlow,
      false,
    );
    assert.equal(
      dueGroups({ now: T0 + 5 * 60_000, lastFastAt: T0, lastSlowAt: T0, force: false }).runSlow,
      true,
    );
  });

  it("a forced refresh (after approve/reject) always fetches both groups", () => {
    assert.deepEqual(dueGroups({ now: T0 + 1, lastFastAt: T0, lastSlowAt: T0, force: true }), {
      runFast: true,
      runSlow: true,
    });
  });

  it("one visible hour = 60 fast + 12 slow group runs (was 120 polls x 9 calls)", () => {
    let lastFast = 0;
    let lastSlow = 0;
    let fastRuns = 0;
    let slowRuns = 0;
    // The provider fetches on mount, then ticks every FAST_POLL_MS.
    for (let t = T0; t < T0 + 3_600_000; t += FAST_POLL_MS) {
      const { runFast, runSlow } = dueGroups({ now: t, lastFastAt: lastFast, lastSlowAt: lastSlow, force: false });
      if (runFast) {
        fastRuns += 1;
        lastFast = t;
      }
      if (runSlow) {
        slowRuns += 1;
        lastSlow = t;
      }
    }
    assert.equal(fastRuns, 60);
    assert.equal(slowRuns, 12);
    // Fast group = up to 4 calls, slow group = up to 5 calls (tasks, projects,
    // batch-assignees, reminders + shared cache) → at most 300 vs 1080 before.
    assert.ok(fastRuns * 4 + slowRuns * 5 <= 300);
  });
});

describe("forced refresh de-duplication", () => {
  it("skips the dashboard's duplicate refetch right after the provider's refresh", () => {
    assert.equal(
      shouldSkipForcedRefresh({ now: T0 + 500, lastForcedAt: T0, lastForcedSeq: 1, currentSeq: 1 }),
      true,
    );
  });

  it("never skips the refresh for a second approval made within 2 s", () => {
    assert.equal(
      shouldSkipForcedRefresh({ now: T0 + 500, lastForcedAt: T0, lastForcedSeq: 1, currentSeq: 2 }),
      false,
    );
  });

  it("does not skip once the dedupe window has passed", () => {
    assert.equal(
      shouldSkipForcedRefresh({
        now: T0 + FORCED_DEDUPE_MS,
        lastForcedAt: T0,
        lastForcedSeq: 1,
        currentSeq: 1,
      }),
      false,
    );
  });

  it("does not skip the very first forced refresh", () => {
    assert.equal(
      shouldSkipForcedRefresh({ now: T0, lastForcedAt: 0, lastForcedSeq: -1, currentSeq: 0 }),
      false,
    );
  });
});

describe("orderNotifications", () => {
  it("keeps reminders first in API order, then the rest newest first", () => {
    const items = [
      notif({ key: "old", type: "hold_request", createdAt: "2026-01-01T00:00:00Z" }),
      notif({ key: "rem1", type: "follow_up_reminder", createdAt: "2026-01-01T00:00:00Z" }),
      notif({ key: "new", type: "access_request", createdAt: "2026-03-01T00:00:00Z" }),
      notif({ key: "rem2", type: "follow_up_reminder", createdAt: "2026-05-01T00:00:00Z" }),
      notif({ key: "mid", type: "file_version", createdAt: "2026-02-01T00:00:00Z" }),
    ];
    assert.deepEqual(
      orderNotifications(items).map((n) => n.key),
      ["rem1", "rem2", "new", "mid", "old"],
    );
  });

  it("does not mutate the input array", () => {
    const items = [
      notif({ key: "a", type: "hold_request", createdAt: "2026-01-01T00:00:00Z" }),
      notif({ key: "b", type: "hold_request", createdAt: "2026-02-01T00:00:00Z" }),
    ];
    orderNotifications(items);
    assert.deepEqual(items.map((n) => n.key), ["a", "b"]);
  });
});

describe("notificationsSignature (skip re-render when nothing changed)", () => {
  it("is equal for equal content in new objects", () => {
    const a = [notif({ key: "k", type: "hold_request", actionable: true })];
    const b = [notif({ key: "k", type: "hold_request", actionable: true })];
    assert.equal(notificationsSignature(a), notificationsSignature(b));
  });

  it("changes when an item changes (e.g. no longer actionable)", () => {
    const a = [notif({ key: "k", type: "hold_request", actionable: true })];
    const b = [notif({ key: "k", type: "hold_request", actionable: false })];
    assert.notEqual(notificationsSignature(a), notificationsSignature(b));
  });

  it("changes when an item is added", () => {
    const a = [notif({ key: "k", type: "hold_request" })];
    const b = [...a, notif({ key: "k2", type: "hold_request" })];
    assert.notEqual(notificationsSignature(a), notificationsSignature(b));
  });
});
