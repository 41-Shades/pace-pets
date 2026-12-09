import { installExtensionRuntimeHooks } from "./helpers/extension-runtime.js";

import { describe, expect, it, vi } from "vitest";

installExtensionRuntimeHooks();

function rawFiveHourUsage(resetAfterSeconds) {
  return {
    subscription: {
      primary: {
        remaining_percent: 42.25,
        reset_after_seconds: resetAfterSeconds,
        limit_window_seconds: 5 * 60 * 60,
      },
    },
  };
}

function normalizedSample(id, collectedAt, resetAfterSeconds) {
  return {
    id,
    collectedAt,
    windows: globalThis.CodexWeeklyUsage.normalizeWhamUsage(
      rawFiveHourUsage(resetAfterSeconds),
    ).windows,
  };
}

describe("relative usage reset normalization", () => {
  it.each([
    { reset_at: 1e20 },
    { reset_after_seconds: 1e308 },
    { reset_at: { toString: null } },
  ])(
    "keeps a valid window when a sibling reset exceeds the date range",
    (reset) => {
      const usage = rawFiveHourUsage(3600);
      usage.subscription.secondary = {
        used_percent: 10,
        window_duration_mins: 10080,
        ...reset,
      };
      const { normalizeWhamUsage } = globalThis.CodexWeeklyUsage;
      expect(Object.keys(normalizeWhamUsage(usage).windows)).toEqual([
        "fiveHour",
      ]);
      expect(() =>
        normalizeWhamUsage({ secondary: usage.subscription.secondary }),
      ).toThrow("ChatGPT usage response changed");
    },
  );

  it("uses a valid relative reset when the absolute reset is out of range", () => {
    const usage = rawFiveHourUsage(3600);
    const { normalizeWhamUsage } = globalThis.CodexWeeklyUsage;
    const expected = normalizeWhamUsage(usage);
    usage.subscription.primary.reset_at = 1e20;
    expect(normalizeWhamUsage(usage)).toEqual(expected);
    usage.subscription.primary.resetAt = "2026-05-25T16:05:00Z";
    expect(normalizeWhamUsage(usage).windows.fiveHour.resetsAt).toBe(
      "2026-05-25T16:05:00.000Z",
    );
  });

  it("keeps reset timestamps stable across poll timing jitter", () => {
    vi.setSystemTime(new Date("2026-05-25T12:00:00.125Z"));
    const firstReset = globalThis.CodexWeeklyUsage.normalizeWhamUsage(
      rawFiveHourUsage(60 * 60),
    ).windows.fiveHour.resetsAt;
    vi.setSystemTime(new Date("2026-05-25T12:05:00.875Z"));
    const secondReset = globalThis.CodexWeeklyUsage.normalizeWhamUsage(
      rawFiveHourUsage(55 * 60),
    ).windows.fiveHour.resetsAt;

    expect(firstReset).toBe("2026-05-25T13:01:00.000Z");
    expect(secondReset).toBe(firstReset);
  });

  it("keeps positive relative resets after their observation time", () => {
    vi.setSystemTime(new Date("2026-05-25T12:00:10.000Z"));

    const reset = globalThis.CodexWeeklyUsage.normalizeWhamUsage(
      rawFiveHourUsage(5),
    ).windows.fiveHour.resetsAt;

    expect(reset).toBe("2026-05-25T12:01:00.000Z");
  });

  it.each([0, -1])(
    "treats a %i-second exhausted window as already ended",
    (seconds) => {
      vi.setSystemTime(new Date("2026-05-25T12:00:45Z"));
      const usage = rawFiveHourUsage(seconds);
      usage.subscription.primary.remaining_percent = 0;
      const windowData =
        globalThis.CodexWeeklyUsage.normalizeWhamUsage(usage).windows.fiveHour;
      expect(windowData.resetsAt).toBe("2026-05-25T12:00:00.000Z");
      expect(
        globalThis.PacePetsLogic.pacePresentationForWindow(windowData, {
          atMs: Date.now(),
        }).state.key,
      ).toBe("muted");
    },
  );

  it("compacts equivalent jittered polls into the plateau interval", () => {
    vi.setSystemTime(new Date("2026-05-25T12:00:00.125Z"));
    const first = normalizedSample(
      "first",
      "2026-05-25T12:00:00.125Z",
      60 * 60,
    );
    vi.setSystemTime(new Date("2026-05-25T12:05:00.875Z"));
    const jittered = normalizedSample(
      "jittered",
      "2026-05-25T12:05:00.875Z",
      55 * 60,
    );

    expect(
      globalThis.CodexUsageHistory.normalizeHistory({
        samples: [first, jittered],
      }).samples.map((sample) => sample.id),
    ).toEqual(["first"]);
  });
});

it("extends an elapsed estimate for a positive offset and honors a subsequent absolute reset", async () => {
  const store = globalThis.CodexUsageHistory;
  const original = "2026-05-25T13:00:00.000Z";
  const previous = {
    collectedAt: "2026-05-25T12:59:10.000Z",
    windows: {
      fiveHour: {
        resetsAt: original,
        remainingPercent: 60,
        windowMinutes: 300,
      },
    },
  };
  let history = { samples: [previous] };
  chrome.storage.local.get.mockImplementation((_key, done) =>
    done({ [store.HISTORY_STORAGE_KEY]: history }),
  );
  vi.setSystemTime(new Date("2026-05-25T13:00:05Z"));
  const raw = rawFiveHourUsage(15);
  const prepare = () =>
    store.runUsageDataTransaction((data) =>
      data.prepareUsageSnapshot(
        globalThis.CodexWeeklyUsage.normalizeWhamUsage(raw),
      ),
    );
  const active = await prepare();
  expect(active.sample.windows.fiveHour).toMatchObject({
    resetsAt: "2026-05-25T13:01:00.000Z",
    resetIdentityAt: original,
  });
  history = active.history;
  vi.setSystemTime(new Date("2026-05-25T13:00:20Z"));
  raw.subscription.primary.reset_at = "2026-05-25T13:00:45.000Z";
  const absolute = (await prepare()).sample.windows.fiveHour;
  expect(absolute.resetsAt).toBe(raw.subscription.primary.reset_at);
  expect(absolute).not.toHaveProperty("resetIdentityAt");
});
