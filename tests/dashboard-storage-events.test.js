import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { importExtensionScript } from "./helpers/extension-runtime.js";

function deferredPromise() {
  let resolve;
  let reject;
  const promise = new Promise((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, reject, resolve };
}

beforeAll(async () => {
  await importExtensionScript("collector/extension/usage-values.js");
  await importExtensionScript("collector/extension/usage-windows.js");
  await importExtensionScript("collector/extension/held-zero-state.js");
  await importExtensionScript("collector/extension/dashboard-state-loader.js");
  await importExtensionScript("collector/extension/dashboard-app-core.js");
  await importExtensionScript("collector/extension/dashboard-state-methods.js");
  await importExtensionScript("collector/extension/dashboard-event-methods.js");
  await importExtensionScript(
    "collector/extension/dashboard-history-timing-methods.js",
  );
  await importExtensionScript(
    "collector/extension/dashboard-history-methods.js",
  );
});

afterEach(() => vi.unstubAllGlobals());

function storageApp(readState) {
  let storageListener;
  vi.stubGlobal("chrome", {
    storage: {
      onChanged: {
        addListener: (listener) => {
          storageListener = listener;
        },
      },
    },
  });
  vi.stubGlobal("CodexUsageHistory", {
    HISTORY_STORAGE_KEY: "history",
    REFRESH_STATUS_STORAGE_KEY: "status",
    normalizeRefreshStatus: (value) => value ?? null,
    normalizeHistory: (value) => value ?? { samples: [] },
  });
  const app = Object.create(globalThis.PacePetsDashboardApp.prototype);
  app.elements = { clearDataError: { textContent: "" } };
  app.DEVELOPER_OPTIONS_STORAGE_KEY = "developerOptions";
  app.EXTENSION_STORAGE = {
    isLocalArea: (area) => area === "local",
    hasAnyChange: (changes, keys) => keys.some((key) => key in changes),
  };
  app.syncAudioPreferenceChange = vi.fn();
  app.currentHistory = { samples: [{ id: "cached" }] };
  app.renderHistory = vi.fn(() => app.completeHistoryPresentation());
  app.renderResetExhaustedPreview = vi.fn();
  app.paceView = {
    playPendingSpecialTransition: vi.fn(),
    renderStateRail: vi.fn(),
  };
  app.dashboardStateLoader =
    globalThis.PacePetsDashboardStateLoader.createController({
      applyState: (state) => app.applyDashboardState(state),
      readState,
    });
  app.bindStorageEvents();
  return { app, storageListener };
}

function dashboardState(refreshStatus) {
  return {
    developerOptions: {},
    history: { samples: [{ id: "stored" }] },
    refreshStatus,
    refreshWindowSelection: false,
  };
}

it("syncs audio-only changes without suppressing combined history updates", async () => {
  const state = dashboardState({ ok: true });
  const readState = vi.fn(async () => state);
  const { app, storageListener } = storageApp(readState);
  const audio = { newValue: { enabled: true } };

  storageListener({ audio }, "local");
  expect(app.syncAudioPreferenceChange).toHaveBeenCalledOnce();
  expect(readState).not.toHaveBeenCalled();

  storageListener({ audio, history: { newValue: state.history } }, "local");
  expect(app.syncAudioPreferenceChange).toHaveBeenCalledTimes(2);
  expect(readState).toHaveBeenCalledOnce();
  await vi.waitFor(() => expect(app.currentHistory).toEqual(state.history));
});

describe("dashboard refresh-status storage ordering", () => {
  it("forgets a peer's cleared hold before reloading an expired reading from the same window", async () => {
    const pending = deferredPromise();
    const { app, storageListener } = storageApp(() => pending.promise);
    const load = vi.spyOn(app, "loadDashboard");
    const resetsAt = "2026-05-25T12:00:00.000Z";
    const windows = {
      weekly: { resetsAt, remainingPercent: 0, windowMinutes: 10080 },
    };
    app.currentHeldZeroStates = {
      weekly: { resetsAt, stateKey: "singularity" },
    };
    app.currentRefreshStatus = { heldZeroStates: app.currentHeldZeroStates };
    app.presentedStateKeysByWindow = () => ({ weekly: "muted" });
    storageListener(
      {
        history: { oldValue: app.currentHistory },
        status: { oldValue: app.currentRefreshStatus },
      },
      "local",
    );
    expect(app.currentHeldZeroStates).toEqual({});
    expect(app.currentHistory.samples).toEqual([]);
    expect(app.currentRefreshStatus).toBeNull();
    const state = dashboardState({ ok: true });
    state.history.samples = [{ windows }];
    pending.resolve(state);
    await load.mock.results[0].value;
    expect(
      app.updateCurrentHeldZeroStates(
        app.currentHistory,
        app.currentRefreshStatus,
        windows,
        Date.parse(resetsAt) + 60_000,
      ),
    ).toEqual({});
  });
  it.each(["resolve", "reject"])(
    "keeps a newer failure authoritative when the older load will %s",
    async (settlement) => {
      const staleRead = deferredPromise();
      const currentRead = deferredPromise();
      const oldStatus = { ok: true, refreshedAt: "2026-05-25T12:00:00Z" };
      const failure = {
        ok: false,
        authFailure: true,
        refreshedAt: "2026-05-25T12:01:00Z",
      };
      const readState = vi
        .fn()
        .mockReturnValueOnce(staleRead.promise)
        .mockReturnValueOnce(currentRead.promise);
      const { app, storageListener } = storageApp(readState);
      const loadDashboard = vi.spyOn(app, "loadDashboard");
      const staleLoad = app.loadDashboard();

      storageListener({ status: { newValue: failure } }, "local");
      expect(readState).toHaveBeenCalledTimes(2);
      expect(app.dashboardPresentationAuthoritative).toBe(false);
      expect(app.paceView.playPendingSpecialTransition).not.toHaveBeenCalled();

      currentRead.resolve(dashboardState(failure));
      await loadDashboard.mock.results[1].value;
      if (settlement === "reject") {
        staleRead.reject(new Error("Older read failed"));
      } else {
        staleRead.resolve(dashboardState(oldStatus));
      }
      await expect(staleLoad).resolves.toBe(false);

      expect(app.currentRefreshStatus).toEqual(failure);
      expect(app.renderHistory).toHaveBeenCalledOnce();
      expect(app.renderHistory).toHaveBeenCalledWith(
        dashboardState(failure).history,
        failure,
      );
      expect(app.dashboardPresentationAuthoritative).toBe(true);
      expect(app.paceView.playPendingSpecialTransition).toHaveBeenCalledOnce();
    },
  );

  it("keeps status-only updates lightweight when no load is pending", () => {
    const readState = vi.fn();
    const { app, storageListener } = storageApp(readState);
    const failure = { ok: false, refreshedAt: "2026-05-25T12:01:00Z" };

    storageListener({ status: { newValue: failure } }, "local");

    expect(readState).not.toHaveBeenCalled();
    expect(app.currentRefreshStatus).toBe(failure);
    expect(app.renderHistory).toHaveBeenCalledWith(
      app.currentHistory,
      failure,
      {
        refreshChart: false,
      },
    );
  });
});

it("renders the committed history and status together if the dashboard reread fails", async () => {
  const { app, storageListener } = storageApp(async () => {
    throw new Error("Read failed");
  });
  const status = { ok: true, refreshedAt: "2026-05-25T12:01:00Z" };
  const history = { samples: [{ id: "new" }] };
  storageListener(
    { history: { newValue: history }, status: { newValue: status } },
    "local",
  );
  await vi.waitFor(() =>
    expect(app.renderHistory).toHaveBeenCalledWith(history, status),
  );
});

it.each([false, true])(
  "keeps a cached failure unless explicitly removed during a failed reread (removed %s)",
  async (removed) => {
    const { app, storageListener } = storageApp(async () => {
      throw new Error("Read failed");
    });
    const failure = { ok: false, refreshedAt: "2026-05-25T12:01:00Z" };
    app.currentRefreshStatus = failure;
    const history = { samples: [{ id: "new" }] };
    storageListener(
      {
        history: { newValue: history },
        ...(removed && { status: { oldValue: failure } }),
      },
      "local",
    );
    await vi.waitFor(() =>
      expect(app.renderHistory).toHaveBeenCalledWith(
        history,
        removed ? null : failure,
      ),
    );
  },
);

describe("dashboard usage check deadline", () => {
  it("keeps a new deadline when the initial storage read resolves later", async () => {
    const key = "pacePetsManualRefreshCooldownUntil";
    vi.stubGlobal("PacePetsRefreshControl", {
      REFRESH_COOLDOWN_STORAGE_KEY: key,
    });
    const { app } = storageApp(vi.fn());
    const initial = deferredPromise();
    app.EXTENSION_STORAGE.getLocal = vi.fn(() => initial.promise);
    app.dashboardStatus = { setRefreshCooldown: vi.fn() };
    let onChange;
    chrome.storage.onChanged.addListener = (listener) => {
      onChange = listener;
    };

    app.bindRefreshCooldown();
    onChange({ [key]: { newValue: "2026-05-25T12:01:00Z" } }, "local");
    initial.resolve({});
    await initial.promise;
    expect(
      app.dashboardStatus.setRefreshCooldown,
    ).toHaveBeenCalledExactlyOnceWith("2026-05-25T12:01:00Z");
  });
});
