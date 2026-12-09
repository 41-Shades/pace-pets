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

it("keeps an early zero in the same window across relative reset jitter and expiry", async () => {
  const store = globalThis.CodexUsageHistory;
  const firstReadAt = "2026-05-25T12:58:00.125Z";
  const firstReset = "2026-05-25T13:01:00.000Z";
  const firstWindow = {
    remainingPercent: 0,
    resetsAt: firstReset,
    windowMinutes: 300,
  };
  const items = {
    [store.HISTORY_STORAGE_KEY]: {
      samples: [
        { collectedAt: firstReadAt, windows: { fiveHour: firstWindow } },
      ],
    },
  };
  installStorage(items);
  const fetch = vi.spyOn(
    globalThis.PacePetsBackgroundUsageSource,
    "fetchUsageWithProvider",
  );
  async function poll(at, seconds, remainingPercent) {
    vi.setSystemTime(new Date(at));
    fetch.mockResolvedValueOnce({
      primary: {
        remaining_percent: remainingPercent,
        limit_window_seconds: 18000,
        reset_after_seconds: seconds,
      },
    });
    expect(
      (await globalThis.PacePetsBackgroundRefreshRunner.runManualRefresh()).ok,
    ).toBe(true);
    return store.latestSample(items[store.HISTORY_STORAGE_KEY]).windows
      .fiveHour;
  }
  try {
    const live = await poll("2026-05-25T12:59:00.875Z", 59, 0);
    expect(live.resetsAt).toBe(firstReset);
    const held = { fiveHour: { stateKey: "splat", resetsAt: firstReset } };
    expect(items[store.REFRESH_STATUS_STORAGE_KEY].heldZeroStates).toEqual(
      held,
    );
    const expired = await poll("2026-05-25T13:00:30Z", 0, 0);
    expect(expired).toEqual({
      ...firstWindow,
      resetsAt: "2026-05-25T13:00:00.000Z",
      resetIdentityAt: firstReset,
      usedPercent: 100,
    });
    expect(items[store.REFRESH_STATUS_STORAGE_KEY].heldZeroStates).toEqual(
      held,
    );
    const history = await store.readHistory();
    expect(
      globalThis.PacePetsLogic.resetWindowSamples(
        history,
        "fiveHour",
        expired,
      ).map((s) => s.collectedAt),
    ).toEqual([firstReadAt]);
    const stillExpired = await poll("2026-05-25T13:03:30Z", 0, 0);
    expect(stillExpired).toEqual(expired);
    const fresh = await poll("2026-05-25T13:05:00Z", 18000, 100);
    expect(fresh.resetsAt).toBe("2026-05-25T18:05:00.000Z");
    expect(items[store.REFRESH_STATUS_STORAGE_KEY].heldZeroStates).toEqual({});
  } finally {
    fetch.mockRestore();
  }
});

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

it("hides and restores the current failure badge on preference changes", async () => {
  const store = globalThis.CodexUsageHistory;
  const key = globalThis.PacePetsDeveloperOptions.STORAGE_KEY;
  const failure = globalThis.CodexRefreshStatus.failureState(
    new Error("Check failed"),
  );
  const items = { [store.REFRESH_STATUS_STORAGE_KEY]: failure };
  const writes = installStorage(items);
  for (const hidden of [true, false]) {
    const oldValue = items[key];
    items[key] = { badgeHidden: hidden };
    storageChanged({ [key]: { oldValue, newValue: items[key] } }, "local");
    await store.readRefreshStatus();
    expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({
      text: hidden ? "" : "!",
    });
  }
  expect(chrome.action.setTitle).toHaveBeenLastCalledWith({
    title: globalThis.CodexProductMetadata.REFRESH_FAILED_TITLE,
  });
  expect(writes).toEqual([]);
});
