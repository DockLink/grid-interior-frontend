import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import { hashKey, QueryClient } from "@tanstack/query-core";

import { projectFileListPrefixes } from "../../lib/files/file-list-keys.ts";
import { queryKeys } from "../../lib/query/keys.ts";

let qc: QueryClient;

beforeEach(() => {
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
});

afterEach(() => {
  qc.clear();
});

function seed(key: readonly unknown[]) {
  qc.setQueryData(key, { seeded: true });
}

function isInvalidated(key: readonly unknown[]): boolean {
  return Boolean(qc.getQueryState(key)?.isInvalidated);
}

describe("projects list key normalisation", () => {
  it("treats a missing page as page 1 so equivalent requests share one entry", () => {
    assert.equal(
      hashKey(queryKeys.projects.list({ status: "ACTIVE", limit: 100 })),
      hashKey(queryKeys.projects.list({ page: 1, limit: 100, status: "ACTIVE" })),
    );
  });

  it("keeps different pages and filters separate", () => {
    assert.notEqual(
      hashKey(queryKeys.projects.list({ status: "ACTIVE", limit: 100 })),
      hashKey(queryKeys.projects.list({ page: 2, status: "ACTIVE", limit: 100 })),
    );
    assert.notEqual(
      hashKey(queryKeys.projects.list({ status: "ACTIVE", limit: 100 })),
      hashKey(queryKeys.projects.list({ status: "INACTIVE", limit: 100 })),
    );
  });

  it("does not change the params object passed in", () => {
    const params = { status: "ACTIVE" as const, limit: 100 };
    queryKeys.projects.list(params);
    assert.deepEqual(params, { status: "ACTIVE", limit: 100 });
  });
});

describe("cache invalidation still reaches the new shared caches", () => {
  it("project link edits (detail prefix) also refresh the raw links used by supplier pages", async () => {
    seed(queryKeys.projectLinks.raw("p1"));
    seed(queryKeys.projectLinks.raw("p2"));
    await qc.invalidateQueries({ queryKey: queryKeys.projectLinks.detail("p1") });
    assert.equal(isInvalidated(queryKeys.projectLinks.raw("p1")), true);
    assert.equal(isInvalidated(queryKeys.projectLinks.raw("p2")), false);
  });

  it("task mutations (tasks.all) refresh shared open-tasks and my-tasks entries", async () => {
    seed(queryKeys.tasks.openWithAssignees());
    seed(queryKeys.tasks.my("u1"));
    await qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
    assert.equal(isInvalidated(queryKeys.tasks.openWithAssignees()), true);
    assert.equal(isInvalidated(queryKeys.tasks.my("u1")), true);
  });

  it("project changes (projects.all) refresh the shared active-projects list", async () => {
    seed(queryKeys.projects.list({ status: "ACTIVE", limit: 100 }));
    await qc.invalidateQueries({ queryKey: queryKeys.projects.all });
    assert.equal(isInvalidated(queryKeys.projects.list({ status: "ACTIVE", limit: 100 })), true);
  });

  it("an upload/delete in a project refreshes its gallery and recent-file lists", async () => {
    const gallery = ["project-gallery-files", "p1", ["5.0 Site Photos"]] as const;
    const otherGallery = ["project-gallery-files", "p2", ["5.0 Site Photos"]] as const;
    const recent = queryKeys.files.recent("p1", 10);
    const otherRecent = queryKeys.files.recent("p2", 10);
    const global = queryKeys.files.recentGlobal("p1,p2");
    for (const k of [gallery, otherGallery, recent, otherRecent, global]) seed(k);

    for (const queryKey of projectFileListPrefixes("p1")) {
      await qc.invalidateQueries({ queryKey });
    }

    assert.equal(isInvalidated(gallery), true);
    assert.equal(isInvalidated(recent), true);
    assert.equal(isInvalidated(global), true);
    // Other projects' lists are left alone.
    assert.equal(isInvalidated(otherGallery), false);
    assert.equal(isInvalidated(otherRecent), false);
  });

  it("file-list invalidation does not throw away cached download URLs", async () => {
    seed(queryKeys.files.downloadUrl("f1"));
    for (const queryKey of projectFileListPrefixes("p1")) {
      await qc.invalidateQueries({ queryKey });
    }
    assert.equal(isInvalidated(queryKeys.files.downloadUrl("f1")), false);
  });
});

describe("shared cache entries (one request instead of several)", () => {
  it("hooks reading the same key at the same time trigger one request", async () => {
    let calls = 0;
    const read = () =>
      qc.fetchQuery({
        queryKey: queryKeys.tasks.openWithAssignees(),
        queryFn: async () => {
          calls += 1;
          return { tasks: [], assigneeMap: {} };
        },
        staleTime: 30_000,
      });
    // e.g. dashboard Today's Tasks + Team Directory + notifications.
    await Promise.all([read(), read(), read()]);
    await read();
    assert.equal(calls, 1);
  });

  it("a read after the entry was invalidated (task edit) fetches fresh data", async () => {
    let calls = 0;
    const read = () =>
      qc.fetchQuery({
        queryKey: queryKeys.tasks.openWithAssignees(),
        queryFn: async () => {
          calls += 1;
          return { tasks: [], assigneeMap: {} };
        },
        staleTime: 30_000,
      });
    await read();
    await qc.invalidateQueries({ queryKey: queryKeys.tasks.all });
    await read();
    assert.equal(calls, 2);
  });
});

describe("refetchOnWindowFocus option pass-through (use-project-taskables)", () => {
  // Guards the reason the hook only sets the option when defined: an explicit
  // `undefined` would override the app-wide `false` default.
  it("an explicit undefined overrides the global default; omitting it keeps it", () => {
    const client = new QueryClient({
      defaultOptions: { queries: { refetchOnWindowFocus: false } },
    });
    const withUndefined = client.defaultQueryOptions({
      queryKey: ["x"],
      refetchOnWindowFocus: undefined,
    });
    const omitted = client.defaultQueryOptions({ queryKey: ["x"] });
    assert.equal(withUndefined.refetchOnWindowFocus, undefined);
    assert.equal(omitted.refetchOnWindowFocus, false);
  });
});
