(() => {
  "use strict";

  const RATIO_RANGE = Object.freeze([
    PacePetsLogic.PACE_LEVEL_MAX.criticalBehind,
    0,
  ]);
  const PREVIEW_RATIOS = Object.freeze([0.24, 0.2, 0.15, 0.1, 0.05, 0]);

  function boundedIntensity(value) {
    const numericValue = Number(value);
    return Number.isFinite(numericValue)
      ? Math.max(0, Math.min(1, numericValue))
      : null;
  }

  function ratioForIntensity(value) {
    const intensity = boundedIntensity(value);
    if (intensity === null) {
      return null;
    }

    const [floorRatio, capRatio] = RATIO_RANGE;
    return floorRatio - (floorRatio - capRatio) * intensity;
  }

  function intensityForRatio(paceRatio) {
    const numericRatio = Number(paceRatio);
    if (!Number.isFinite(numericRatio)) {
      return 0;
    }

    const [floorRatio, capRatio] = RATIO_RANGE;
    const ratioSpan = floorRatio - capRatio;
    if (ratioSpan <= 0) {
      return 0;
    }

    return Math.max(0, Math.min(1, (floorRatio - numericRatio) / ratioSpan));
  }

  function ratioString(value) {
    return Number(value).toFixed(2);
  }

  function previewOption(ratio) {
    const formattedRatio = ratioString(ratio);
    return Object.freeze({
      intensity: intensityForRatio(ratio),
      label: `Pace ${formattedRatio}`,
      ratio,
      status: `Brake hard intensity preview selected: ${formattedRatio}.`,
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

  globalThis.PacePetsBrakeIntensity = Object.freeze({
    PREVIEW_OPTIONS,
    PREVIEW_OPTIONS_BY_VALUE,
    PREVIEW_RATIOS,
    PREVIEW_VALUES,
    RATIO_RANGE,
    boundedIntensity,
    intensityForRatio,
    normalizePreviewValue,
    previewOptionForValue,
    previewRatioForValue,
    ratioForIntensity,
  });
})();
