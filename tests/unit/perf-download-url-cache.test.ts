import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it, mock } from "node:test";

import { QueryClient } from "@tanstack/query-core";

import {
  downloadUrlFreshFor,
  EXPIRY_MARGIN_MS,
  filesNeedingUrls,
  MAX_REUSE_MS,
} from "../../lib/files/download-url-freshness.ts";
import { queryKeys } from "../../lib/query/keys.ts";
import type { DownloadUrlResponse } from "../../types/files.ts";

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();

describe("downloadUrlFreshFor", () => {
  it("reuses a URL until 1 minute before it expires", () => {
    const data = { downloadUrl: "u", expiresAt: iso(T0 + 10 * 60_000) };
    assert.equal(downloadUrlFreshFor(data, T0), 10 * 60_000 - EXPIRY_MARGIN_MS);
  });

  it("never reuses longer than 30 minutes, even for long-lived URLs", () => {
    const data = { downloadUrl: "u", expiresAt: iso(T0 + 7 * 24 * 3_600_000) };
    assert.equal(downloadUrlFreshFor(data, T0), MAX_REUSE_MS);
  });

  it("does not reuse expired or nearly expired URLs", () => {
    assert.equal(downloadUrlFreshFor({ downloadUrl: "u", expiresAt: iso(T0 - 1) }, T0), 0);
    assert.equal(downloadUrlFreshFor({ downloadUrl: "u", expiresAt: iso(T0 + 30_000) }, T0), 0);
  });

  it("does not cache when the expiry is missing or unexpected", () => {
    assert.equal(downloadUrlFreshFor(undefined, T0), 0);
    assert.equal(downloadUrlFreshFor({ downloadUrl: "u", expiresAt: "" }, T0), 0);
    assert.equal(downloadUrlFreshFor({ downloadUrl: "u", expiresAt: "not-a-date" }, T0), 0);
    // A numeric duration must not be parsed as a far-future date.
    assert.equal(
      downloadUrlFreshFor({ downloadUrl: "u", expiresAt: 3600 as unknown as string }, T0),
      0,
    );
  });
});

describe("download URL cache with a real QueryClient", () => {
  let qc: QueryClient;
  let calls: number;
  let expiresInMs: number;

  // Same key / staleTime rule as lib/files/file-cache.ts (downloadUrlQueryOptions).
  const fetchUrl = (fileId: string) =>
    qc.fetchQuery({
      queryKey: queryKeys.files.downloadUrl(fileId),
      queryFn: async (): Promise<DownloadUrlResponse> => {
        calls += 1;
        return { downloadUrl: `https://s3/${fileId}?v=${calls}`, expiresAt: iso(Date.now() + expiresInMs) };
      },
      staleTime: (query) => downloadUrlFreshFor(query.state.data as DownloadUrlResponse | undefined),
    });

  beforeEach(() => {
    mock.timers.enable({ apis: ["Date"], now: T0 });
    qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    calls = 0;
    expiresInMs = 60 * 60_000;
  });

  afterEach(() => {
    qc.clear();
    mock.timers.reset();
  });

  it("serves remounts / other screens from cache while the URL is valid", async () => {
    const first = await fetchUrl("f1");
    mock.timers.tick(29 * 60_000);
    const again = await fetchUrl("f1");
    assert.equal(calls, 1);
    assert.equal(again.downloadUrl, first.downloadUrl);
  });

  it("fetches a new URL once the reuse window has passed", async () => {
    await fetchUrl("f1");
    mock.timers.tick(MAX_REUSE_MS + 1);
    await fetchUrl("f1");
    assert.equal(calls, 2);
  });

  it("refetches before a short-lived URL expires", async () => {
    expiresInMs = 5 * 60_000;
    await fetchUrl("f1");
    mock.timers.tick(5 * 60_000 - EXPIRY_MARGIN_MS + 1);
    await fetchUrl("f1");
    assert.equal(calls, 2);
  });

  it("concurrent requests for the same file share one API call", async () => {
    await Promise.all([fetchUrl("f1"), fetchUrl("f1"), fetchUrl("f1")]);
    assert.equal(calls, 1);
  });

  it("different files are cached separately", async () => {
    await fetchUrl("f1");
    await fetchUrl("f2");
    assert.equal(calls, 2);
  });

  it("forgetting a file (replaced/deleted) forces a fresh URL", async () => {
    await fetchUrl("f1");
    qc.removeQueries({ queryKey: queryKeys.files.downloadUrl("f1"), exact: true });
    await fetchUrl("f1");
    assert.equal(calls, 2);
  });
});

describe("filesNeedingUrls (gallery load-as-you-scroll)", () => {
  const files = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }];

  it("only requests URLs for tiles that are on or near the screen", () => {
    const visible = new Set(["a", "b"]);
    assert.deepEqual(filesNeedingUrls(files, {}, true, visible).map((f) => f.id), ["a", "b"]);
  });

  it("skips files that already have a URL", () => {
    const visible = new Set(["a", "b"]);
    assert.deepEqual(
      filesNeedingUrls(files, { a: "url" }, true, visible).map((f) => f.id),
      ["b"],
    );
  });

  it("falls back to loading every image without IntersectionObserver", () => {
    assert.deepEqual(
      filesNeedingUrls(files, { c: "url" }, false, new Set()).map((f) => f.id),
      ["a", "b", "d"],
    );
  });
});
