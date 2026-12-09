import { describe, expect, it } from "vitest";
import { installExtensionRuntimeHooks } from "./helpers/extension-runtime.js";

installExtensionRuntimeHooks();

describe("sprint motion", () => {
  it.each([
    [1.75, 0, 640, 1, [8000, 12000]],
    [4.375, 0.5, 480, 1.6, [5200, 8300]],
    [7, 1, 320, 2.2, [2400, 4600]],
    [25, 1, 285, 2.8, [2000, 3800]],
    [50, 1, 267.5, 3.15, [1800, 3400]],
    [100, 1, 250, 3.5, [1600, 3000]],
    [200, 1, 250, 3.5, [1600, 3000]],
  ])(
    "scales the scooter and exhaust at pace %s",
    (ratio, baseIntensity, bounceMs, driftScale, delayRange) => {
      const motion = globalThis.PacePetsSprintIntensity.motionForRatio(ratio);

      expect(motion.baseIntensity).toBeCloseTo(baseIntensity);
      expect(motion.bounceDurationScale * 640).toBeCloseTo(bounceMs);
      expect(motion.smokeDriftXScale).toBeCloseTo(driftScale);
      expect(motion.speedBumpDelayRangeMs).toEqual(delayRange);
    },
  );

  it.each([
    [4.375, 1.85],
    [7, 2.7],
    [25, 3.15],
    [50, 3.375],
    [100, 3.6],
    [200, 3.6],
  ])("scales the jump at pace %s", (ratio, expectedLift) => {
    const motion = globalThis.PacePetsSprintIntensity.motionForRatio(ratio);
    expect(motion.speedBumpLiftScale).toBeCloseTo(expectedLift);
  });
});
