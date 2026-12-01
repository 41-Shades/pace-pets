import { beforeAll, expect, it, vi } from "vitest";
import {
  importExtensionScript,
  installExtensionRuntimeHooks,
} from "./helpers/extension-runtime.js";

installExtensionRuntimeHooks();

const subscription = {
  primary: {
    remaining_percent: 50,
    reset_at: "2026-05-25T15:00:00Z",
    limit_window_seconds: 18000,
  },
};
const syncMenus = vi.fn().mockResolvedValue();
let storageChanged;

beforeAll(async () => {
  const event = { addListener: vi.fn() };
  Object.assign(chrome.runtime, {
    onConnect: event,
    onInstalled: event,
    onMessage: event,
    onStartup: event,
  });
  chrome.action = {
    onClicked: event,
    setBadgeText: vi.fn().mockResolvedValue(),
    setBadgeBackgroundColor: vi.fn().mockResolvedValue(),
    setTitle: vi.fn().mockResolvedValue(),
  };
  chrome.alarms = { onAlarm: event, create: vi.fn().mockResolvedValue() };
  chrome.storage.onChanged = {
    addListener: (listener) => {
      storageChanged = listener;
    },
  };
  globalThis.importScripts = () => {};
  globalThis.PacePetsBackgroundContextMenu = {
    syncBadgeContextMenus: syncMenus,
  };
  globalThis.PacePetsBackgroundDevPreviewBroker = {
    createController: () => ({}),
  };
  globalThis.PacePetsUsagePermissions = {
    hasChatGptHostPermission: async () => true,
  };
  globalThis.PacePetsBackgroundUsageSource = {
    fetchUsageWithProvider: async () => ({ subscription }),
  };
  for (const script of [
    "background-logic",
    "background-transition-refresh",
    "background-badge-presentation",
    "background-refresh-runner",
    "background",
  ]) {
    await importExtensionScript(`collector/extension/${script}.js`);
  }
});

function installStorage(items, rejectCommit = false) {
  const writes = [];
  const historyKey = globalThis.CodexUsageHistory.HISTORY_STORAGE_KEY;
  chrome.storage.local.get.mockImplementation((_keys, done) =>
    done({ ...items }),
  );
  chrome.storage.local.set.mockImplementation((values, done) => {
    writes.push(values);
    if (rejectCommit && historyKey in values) {
      chrome.runtime.lastError = { message: "Unable to save usage" };
      done();
      chrome.runtime.lastError = null;
      return;
    }
    Object.assign(items, values);
    done();
  });
  return writes;
}

it("reports a failed commit, preserving the prior history and withholding the success badge", async () => {
  const store = globalThis.CodexUsageHistory;
  const priorHistory = store.normalizeHistory({
    samples: [
      {
        collectedAt: "2026-05-25T11:55:00Z",
        windows: {
          fiveHour: {
            remainingPercent: 75,
            resetsAt: subscription.primary.reset_at,
            windowMinutes: 300,
          },
        },
      },
    ],
  });
  const items = { [store.HISTORY_STORAGE_KEY]: priorHistory };
  const writes = installStorage(items, true);
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  try {
    const result =
      await globalThis.PacePetsBackgroundRefreshRunner.runManualRefresh();
    expect(result.ok).toBe(false);
    expect(
      writes.find((values) => store.HISTORY_STORAGE_KEY in values)?.[
        store.REFRESH_STATUS_STORAGE_KEY
      ]?.ok,
    ).toBe(true);
    expect(items[store.HISTORY_STORAGE_KEY]).toEqual(priorHistory);
    expect(items[store.REFRESH_STATUS_STORAGE_KEY]?.ok).toBe(false);
    expect(chrome.action.setBadgeText).toHaveBeenCalledExactlyOnceWith({
      text: "!",
    });
  } finally {
    warn.mockRestore();
  }
});

it("publishes a committed reading once, then advances only status on an unchanged plateau", async () => {
  const runner = globalThis.PacePetsBackgroundRefreshRunner;
  const { HISTORY_STORAGE_KEY, REFRESH_STATUS_STORAGE_KEY } =
    globalThis.CodexUsageHistory;
  const items = {};
  const writes = installStorage(items);
  const published = [];
  chrome.action.setBadgeText.mockImplementation(async () => {
    published.push({
      ok: items[REFRESH_STATUS_STORAGE_KEY]?.ok,
      samples: items[HISTORY_STORAGE_KEY]?.samples.length,
    });
  });
  expect((await runner.runManualRefresh()).ok).toBe(true);
  expect(published).toEqual([{ ok: true, samples: 1 }]);
  const commit = writes.find((values) => HISTORY_STORAGE_KEY in values);
  expect(commit[REFRESH_STATUS_STORAGE_KEY]).toMatchObject({
    ok: true,
    stored: true,
  });
  storageChanged(
    Object.fromEntries(
      Object.entries(commit).map(([key, newValue]) => [key, { newValue }]),
    ),
    "local",
  );
  await vi.waitFor(() => expect(syncMenus).toHaveBeenCalledOnce());
  expect(chrome.action.setBadgeText).toHaveBeenCalledOnce();

  vi.setSystemTime(new Date("2026-05-25T12:01:00Z"));
  expect((await runner.runManualRefresh()).ok).toBe(true);
  const lastWrite = writes.at(-1);
  expect(Object.keys(lastWrite)).toEqual([REFRESH_STATUS_STORAGE_KEY]);
  expect(lastWrite[REFRESH_STATUS_STORAGE_KEY]).toMatchObject({
    ok: true,
    refreshedAt: "2026-05-25T12:01:00.000Z",
    stored: false,
    sampleCount: 1,
  });
  expect(chrome.action.setBadgeText).toHaveBeenCalledTimes(2);
});

it("presents independent preference changes, history repairs, and removals", async () => {
  const store = globalThis.CodexUsageHistory;
  const items = {};
  installStorage(items);
  chrome.action.setBadgeText.mockResolvedValue();
  await globalThis.PacePetsBackgroundRefreshRunner.runManualRefresh();
  const historyKey = store.HISTORY_STORAGE_KEY;
  const optionsKey = globalThis.PacePetsDeveloperOptions.STORAGE_KEY;
  const paint = chrome.action.setBadgeText;
  paint.mockClear();

  items[optionsKey] = { badgeHidden: true };
  storageChanged({ [optionsKey]: { newValue: items[optionsKey] } }, "local");
  await store.readRefreshStatus();
  expect(paint).toHaveBeenCalledExactlyOnceWith({ text: "" });

  delete items[optionsKey];
  storageChanged({ [historyKey]: { newValue: items[historyKey] } }, "local");
  await store.readRefreshStatus();
  expect(paint.mock.lastCall[0].text).not.toBe("");

  delete items[historyKey];
  delete items[store.REFRESH_STATUS_STORAGE_KEY];
  storageChanged(
    {
      [historyKey]: { oldValue: {} },
      [store.REFRESH_STATUS_STORAGE_KEY]: { oldValue: {} },
    },
    "local",
  );
  await store.readRefreshStatus();
  expect(paint).toHaveBeenCalledTimes(3);
  expect(paint).toHaveBeenLastCalledWith({ text: "" });
});
