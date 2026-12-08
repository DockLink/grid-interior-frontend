import { expect, test, type Page } from "@playwright/test";

/**
 * Network budget checks for the polling fixes. Needs a running app + backend
 * and a test login (see auth.setup.ts: PLAYWRIGHT_TEST_EMAIL / _PASSWORD).
 *
 * The browser clock is fast-forwarded with page.clock, so "10 minutes" of
 * polling runs in seconds. Only background (timer-driven) calls are counted.
 *
 *   npx playwright test perf-network-budget
 */

const MIN = 60_000;

const APPEARANCE = /\/api\/app-settings\/appearance(\?|$)/;
// One call of the notifications "fast" group (runs every 60 s while visible).
const NOTIF_FAST = /\/api\/file-notifications(\?|$)/;

function countRequests(page: Page, pattern: RegExp) {
  const counter = { count: 0 };
  page.on("request", (req) => {
    if (req.method() === "GET" && pattern.test(new URL(req.url()).pathname + new URL(req.url()).search)) {
      counter.count += 1;
    }
  });
  return counter;
}

/** Lets the test flip document.visibilityState like a real tab switch. */
async function installVisibilityControl(page: Page) {
  await page.addInitScript(() => {
    let hidden = false;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      get: () => (hidden ? "hidden" : "visible"),
    });
    Object.defineProperty(document, "hidden", {
      configurable: true,
      get: () => hidden,
    });
    (window as unknown as { __setHidden: (h: boolean) => void }).__setHidden = (h: boolean) => {
      hidden = h;
      document.dispatchEvent(new Event("visibilitychange"));
    };
  });
}

async function setHidden(page: Page, hidden: boolean) {
  await page.evaluate((h) => {
    (window as unknown as { __setHidden: (h: boolean) => void }).__setHidden(h);
  }, hidden);
}

async function openDashboardAndSettle(page: Page) {
  await page.clock.install();
  await installVisibilityControl(page);
  await page.goto("/");
  await expect(page).not.toHaveURL(/\/login/, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");
}

test.describe("background polling budget", () => {
  test("visible tab: ~1 notification poll per minute, appearance at most once per 10 min", async ({ page }) => {
    await openDashboardAndSettle(page);
    const notif = countRequests(page, NOTIF_FAST);
    const appearance = countRequests(page, APPEARANCE);

    await page.clock.runFor(10 * MIN);
    await page.waitForLoadState("networkidle");

    // Before the fix: 20 notification polls and 20 appearance calls in 10 min.
    expect(notif.count).toBeGreaterThanOrEqual(8);
    expect(notif.count).toBeLessThanOrEqual(11);
    expect(appearance.count).toBeLessThanOrEqual(1);
  });

  test("hidden tab: no background polling; one catch-up when visible again", async ({ page }) => {
    await openDashboardAndSettle(page);
    const notif = countRequests(page, NOTIF_FAST);
    const appearance = countRequests(page, APPEARANCE);

    await setHidden(page, true);
    await page.clock.runFor(15 * MIN);
    await page.waitForLoadState("networkidle");
    expect(notif.count).toBe(0);
    expect(appearance.count).toBe(0);

    await setHidden(page, false);
    await page.waitForLoadState("networkidle");
    expect(notif.count).toBe(1);
    expect(appearance.count).toBeLessThanOrEqual(1);
  });

  test("switching tabs back quickly does not refetch appearance", async ({ page }) => {
    await openDashboardAndSettle(page);
    const appearance = countRequests(page, APPEARANCE);

    for (let i = 0; i < 5; i += 1) {
      await setHidden(page, true);
      await page.clock.runFor(10_000);
      await setHidden(page, false);
    }
    await page.waitForLoadState("networkidle");
    expect(appearance.count).toBe(0);
  });
});
