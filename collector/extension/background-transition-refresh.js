(function attachPacePetsBackgroundTransitionRefresh(root) {
  "use strict";

  const PACE_LOGIC = root.PacePetsLogic;
  const REFRESH_SCHEDULE = root.PacePetsRefreshSchedule;
  if (!PACE_LOGIC || !REFRESH_SCHEDULE) {
    throw new Error(
      "Pace logic and refresh schedule must load before background-transition-refresh.js.",
    );
  }

  const MS_PER_MINUTE = 60 * 1000;

  function transitionStartsAt(windowData) {
    const resetMs = PACE_LOGIC.dateMs(windowData?.resetsAt);
    const startMs = PACE_LOGIC.windowStartMs(windowData);
    if (resetMs === null || startMs === null) {
      return Infinity;
    }

    const remaining = PACE_LOGIC.boundedPercent(windowData.remainingPercent);
    if (
      remaining !== null &&
      remaining <= REFRESH_SCHEDULE.TRANSITION_USAGE_REMAINING_PERCENT
    ) {
      return -Infinity;
    }

    const roundingBoundary =
      (REFRESH_SCHEDULE.TRANSITION_TIME_REMAINING_DISPLAY_PERCENT + 0.5) / 100;
    return Math.floor(resetMs - (resetMs - startMs) * roundingBoundary) + 1;
  }

  function nextUsageRefreshAt(windows, startedAtMs) {
    const regular =
      startedAtMs +
      REFRESH_SCHEDULE.USAGE_REFRESH_PERIOD_MINUTES * MS_PER_MINUTE;
    const earliest =
      startedAtMs + REFRESH_SCHEDULE.MIN_USAGE_REFRESH_INTERVAL_MS;
    const starts = Object.values(windows || {}).map(transitionStartsAt);
    return Math.max(earliest, Math.min(regular, ...starts));
  }

  function isTransitionWatchWindow(windowData, atMs = Date.now()) {
    return atMs >= transitionStartsAt(windowData);
  }

  function latestSample(history) {
    return history?.samples?.[history.samples.length - 1] || null;
  }

  async function run({
    lastRefreshState,
    readHistory,
    readRefreshStatus,
    runScheduledRefresh,
    scheduledRefreshActive,
    updatePaceBadgeFromHistory,
  }) {
    if (scheduledRefreshActive()) {
      return;
    }
    const refreshStatus = await readRefreshStatus();
    const effectiveStatus = refreshStatus || lastRefreshState;
    if (effectiveStatus?.ok === false && effectiveStatus.refreshedAt) {
      return;
    }

    const history = await readHistory();
    const windows = latestSample(history)?.windows || {};
    if (
      Object.values(windows).some((windowData) =>
        isTransitionWatchWindow(windowData),
      )
    ) {
      return runScheduledRefresh();
    }
    return updatePaceBadgeFromHistory({ refreshStatus });
  }

  root.PacePetsBackgroundTransitionRefresh = Object.freeze({
    isTransitionWatchWindow,
    run,
    nextUsageRefreshAt,
  });
})(globalThis);
