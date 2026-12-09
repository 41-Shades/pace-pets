(() => {
  "use strict";

  const BASE_PEAK_RATIO = 7;
  const CAP_RATIO = PacePetsLogic.PACE_RATIO_DISPLAY_MAX;
  const MOTION_RATIOS = [
    PacePetsLogic.PACE_LEVEL_MAX.strongAhead,
    BASE_PEAK_RATIO,
    25,
    CAP_RATIO,
  ];
  const BOUNCE_DURATION_SCALES = [1, 0.5, 285 / 640, 250 / 640];
  const SMOKE_DRIFT_X_SCALES = [1, 2.2, 2.8, 3.5];
  const SPEED_BUMP_LIFT_SCALES = [1, 2.7, 3.15, 3.6];
  const MIN_BUMP_DELAYS_MS = [8000, 2400, 2000, 1600];
  const MAX_BUMP_DELAYS_MS = [12000, 4600, 3800, 3000];
  const PREVIEW_RATIOS = Object.freeze([
    1.76,
    2,
    3,
    4,
    5,
    6,
    ...MOTION_RATIOS.slice(1),
  ]);

  function motionForRatio(paceRatio) {
    const numericRatio = Number(paceRatio);
    const ratio = Number.isFinite(numericRatio)
      ? Math.max(MOTION_RATIOS[0], Math.min(CAP_RATIO, numericRatio))
      : MOTION_RATIOS[0];
    const end = MOTION_RATIOS.findIndex(
      (stop, index) => index > 0 && ratio <= stop,
    );
    const startRatio = MOTION_RATIOS[end - 1];
    const endRatio = MOTION_RATIOS[end];
    const progress =
      end === 1
        ? (ratio - startRatio) / (endRatio - startRatio)
        : Math.log(ratio / startRatio) / Math.log(endRatio / startRatio);
    const blend = (values) =>
      values[end - 1] + (values[end] - values[end - 1]) * progress;

    return {
      baseIntensity: end === 1 ? progress : 1,
      bounceDurationScale: blend(BOUNCE_DURATION_SCALES),
      smokeDriftXScale: blend(SMOKE_DRIFT_X_SCALES),
      speedBumpLiftScale: blend(SPEED_BUMP_LIFT_SCALES),
      speedBumpDelayRangeMs: [
        Math.round(blend(MIN_BUMP_DELAYS_MS)),
        Math.round(blend(MAX_BUMP_DELAYS_MS)),
      ],
    };
  }

  function previewOption(ratio) {
    const formattedRatio = ratio.toFixed(2);
    return Object.freeze({
      label: `Pace ${formattedRatio}`,
      ratio,
      status: `Sprint faster intensity preview selected: ${formattedRatio}.`,
      value: formattedRatio,
    });
  }

  const PREVIEW_OPTIONS = Object.freeze(PREVIEW_RATIOS.map(previewOption));
  const PREVIEW_VALUES = Object.freeze(
    PREVIEW_OPTIONS.map((option) => option.value),
  );
  const PREVIEW_OPTIONS_BY_VALUE = Object.freeze(
    Object.fromEntries(PREVIEW_OPTIONS.map((option) => [option.value, option])),
  );

  function normalizePreviewValue(value) {
    return PREVIEW_OPTIONS_BY_VALUE[value]?.value || null;
  }

  function previewOptionForValue(value) {
    return PREVIEW_OPTIONS_BY_VALUE[normalizePreviewValue(value)] || null;
  }

  function previewRatioForValue(value) {
    return previewOptionForValue(value)?.ratio ?? null;
  }

  globalThis.PacePetsSprintIntensity = Object.freeze({
    PREVIEW_OPTIONS,
    PREVIEW_OPTIONS_BY_VALUE,
    PREVIEW_VALUES,
    PREVIEW_RATIOS,
    BASE_PEAK_RATIO,
    motionForRatio,
    normalizePreviewValue,
    previewOptionForValue,
    previewRatioForValue,
  });
})();
