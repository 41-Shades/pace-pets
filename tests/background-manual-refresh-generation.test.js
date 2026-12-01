import {
  importExtensionScript,
  installExtensionRuntimeHooks,
} from "./helpers/extension-runtime.js";

import { beforeEach, describe, expect, it, vi } from "vitest";

function deferredPromise() {
  let resolve;
  const promise = new Promise((promiseResolve) => {
    resolve = promiseResolve;
  });
  return { promise, resolve };
}

const usageData = {
  prepareUsageSnapshot: vi.fn(),
  clearUsageData: vi.fn(),
  readRefreshStatus: vi.fn().mockResolvedValue(null),
  writeRefreshStatus: vi.fn().mockResolvedValue(),
};
const usagePermissions = { hasChatGptHostPermission: vi.fn() };
const usageSource = { fetchUsageWithProvider: vi.fn() };
let refreshRunner;

installExtensionRuntimeHooks();

beforeEach(async () => {
  vi.resetModules();
  usageData.clearUsageData.mockResolvedValue({
    history: { historyVersion: 1, samples: [] },
    refreshStatus: null,
  });
  usagePermissions.hasChatGptHostPermission.mockResolvedValue(true);
  chrome.alarms = { create: vi.fn().mockResolvedValue() };
  const items = {};
  chrome.storage.local.get.mockImplementation((_keys, done) =>
    done({ ...items }),
  );
  chrome.storage.local.set.mockImplementation((values, done) => {
    Object.assign(items, values);
    done();
  });
  globalThis.PacePetsBackgroundBadgePresentation = {
    updateEmptyBadge: vi.fn().mockResolvedValue(),
    applyPaceBadge: vi.fn().mockResolvedValue(),
    preparePaceBadge: vi.fn(),
  };
  globalThis.CodexUsageHistory = {
    runUsageDataTransaction: (operation) => operation(usageData),
  };
  globalThis.PacePetsUsagePermissions = usagePermissions;
  globalThis.PacePetsBackgroundUsageSource = usageSource;
  await importExtensionScript(
    "collector/extension/background-transition-refresh.js",
  );
  await importExtensionScript(
    "collector/extension/background-refresh-runner.js",
  );
  refreshRunner = globalThis.PacePetsBackgroundRefreshRunner;
});

function delayAdmission(stage, entered, released) {
  if (stage === "permission") {
    usagePermissions.hasChatGptHostPermission.mockImplementationOnce(() => {
      entered.resolve();
      return released.promise.then(() => true);
    });
    return;
  }

  const method = stage === "cooldown read" ? "get" : "set";
  chrome.storage.local[method].mockImplementationOnce((_value, done) => {
    entered.resolve();
    released.promise.then(() => done(method === "get" ? {} : undefined));
  });
}

describe("manual refresh generation during admission", () => {
  it.each(["permission", "cooldown read", "cooldown write"])(
    "keeps data cleared when a pre-clear %s check completes",
    async (stage) => {
      const entered = deferredPromise();
      const released = deferredPromise();
      delayAdmission(stage, entered, released);

      const refresh = refreshRunner.runManualRefresh();
      await entered.promise;
      await refreshRunner.runClearUsageData();
      released.resolve();
      await refresh;

      expect(usageData.clearUsageData).toHaveBeenCalledOnce();
      expect(usageSource.fetchUsageWithProvider).not.toHaveBeenCalled();
      expect(usageData.prepareUsageSnapshot).not.toHaveBeenCalled();
      expect(usageData.writeRefreshStatus).not.toHaveBeenCalled();
      expect(refreshRunner.scheduledRefreshActive()).toBe(false);
      expect(refreshRunner.currentRefreshState()).toMatchObject({
        ok: false,
        refreshedAt: null,
      });
    },
  );
});

describe("usage polling across triggers", () => {
  it("uses request starts across worker restarts, concurrent calls, and early alarms", async () => {
    const start = Date.now();
    const windows = {
      weekly: {
        remainingPercent: 1,
        windowMinutes: 10080,
        resetsAt: new Date(start + 300_000).toISOString(),
      },
    };

    usageSource.fetchUsageWithProvider.mockImplementation(async () => {
      vi.setSystemTime(Date.now() + 1_000);
      return {
        subscription: {
          secondary: {
            remaining_percent: 1,
            limit_window_seconds: 604800,
            reset_at: windows.weekly.resetsAt,
          },
        },
      };
    });
    usageData.prepareUsageSnapshot.mockImplementation(async (sample) => ({
      history: { samples: [sample] },
      sample,
      stored: true,
      checkedAt: new Date().toISOString(),
    }));
    globalThis.PacePetsBackgroundBadgePresentation.preparePaceBadge.mockResolvedValue(
      {
        windowKey: "weekly",
        presentedAtMs: start,
        selection: { needsWrite: false },
        presentedStateKeysByWindow: {},
      },
    );
    const [state, manual] = await Promise.all([
      refreshRunner.runScheduledRefresh(),
      refreshRunner.runManualRefresh(),
    ]);
    expect(manual.ok).toBe(true);
    expect(state.refreshedAt).toBe(new Date(start + 1_000).toISOString());
    const due = start + 60_000;
    expect(chrome.alarms.create).toHaveBeenLastCalledWith(
      "refresh-codex-weekly-usage",
      { when: due, periodInMinutes: 5 },
    );

    vi.resetModules();
    await importExtensionScript(
      "collector/extension/background-refresh-runner.js",
    );
    const restarted = globalThis.PacePetsBackgroundRefreshRunner;
    vi.setSystemTime(due - 100);
    await expect(restarted.runManualRefresh()).resolves.toMatchObject({
      cooldownRemainingMs: 100,
    });
    chrome.alarms.create.mockClear();
    await restarted.runScheduledRefresh();
    expect(chrome.alarms.create).toHaveBeenCalledWith(
      "refresh-codex-weekly-usage",
      { when: due, periodInMinutes: 5 },
    );
    expect(usageSource.fetchUsageWithProvider).toHaveBeenCalledOnce();

    vi.setSystemTime(due);
    await restarted.runScheduledRefresh();
    expect(usageSource.fetchUsageWithProvider).toHaveBeenCalledTimes(2);
    expect(chrome.alarms.create).toHaveBeenLastCalledWith(
      "refresh-codex-weekly-usage",
      { when: due + 60_000, periodInMinutes: 5 },
    );
  });
});
