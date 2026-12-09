import { installExtensionRuntimeHooks } from "./helpers/extension-runtime.js";

import { describe, expect, it } from "vitest";

installExtensionRuntimeHooks();

describe("CodexWeeklyUsage account limits", () => {
  const fiveHour = {
    used_percent: 25,
    limit_window_seconds: 18000,
    reset_at: "2026-05-25T17:00:00Z",
  };

  it("continues past an empty primary window and keeps the first valid alias per duration", () => {
    const raw = {
      primary: {},
      fiveHour,
      weekly: { ...fiveHour, limit_window_seconds: 604800 },
    };
    const { normalizeWhamUsage } = globalThis.CodexWeeklyUsage;
    expect(Object.keys(normalizeWhamUsage(raw).windows).sort()).toEqual([
      "fiveHour",
      "weekly",
    ]);
    raw.primary = { ...fiveHour, used_percent: 20 };
    expect(normalizeWhamUsage(raw).windows.fiveHour.remainingPercent).toBe(80);
    expect(
      normalizeWhamUsage({ primary: raw.weekly, fiveHour }).windows,
    ).toMatchObject({
      weekly: { windowMinutes: 10080 },
      fiveHour: { remainingPercent: 75 },
    });
  });

  it.each([false, "  ", [], { value: 0 }, 101])(
    "skips a malformed remaining percentage (%j)",
    (value) => {
      const { normalizeWhamUsage } = globalThis.CodexWeeklyUsage;
      const primary = { ...fiveHour, remaining_percent: value };
      expect(
        normalizeWhamUsage({ primary }).windows.fiveHour.remainingPercent,
      ).toBe(75);
      expect(
        normalizeWhamUsage({ primary: { ...primary, remainingPercent: "0" } })
          .windows.fiveHour.remainingPercent,
      ).toBe(0);
      expect(() =>
        normalizeWhamUsage({ primary: { ...primary, used_percent: [] } }),
      ).toThrow("ChatGPT usage response changed");
    },
  );

  it("ignores additional model limits when resolving account windows", () => {
    const usage = globalThis.CodexWeeklyUsage.normalizeWhamUsage({
      rate_limit: {
        primary_window: {
          used_percent: 10,
          reset_at: "2026-05-26T12:00:00.000Z",
          window_duration_mins: 7 * 24 * 60,
        },
      },
      additional_rate_limits: [
        {
          limit_name: "model-specific",
          metered_feature: "model-specific",
          rate_limit: {
            primary_window: {
              used_percent: 20,
              reset_at: "2026-05-25T17:00:00.000Z",
              window_duration_mins: 5 * 60,
            },
          },
        },
      ],
    });

    expect(usage.windows.weekly).toMatchObject({
      remainingPercent: 90,
      windowMinutes: 10080,
    });
    expect(usage.windows).not.toHaveProperty("fiveHour");
  });
});
