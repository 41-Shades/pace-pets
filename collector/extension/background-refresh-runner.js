(function attachPacePetsBackgroundRefreshRunner(root) {
  "use strict";

  const BADGE_PRESENTATION = root.PacePetsBackgroundBadgePresentation;
  const EXTENSION_STORAGE = root.CodexExtensionStorage;
  const PRODUCT_METADATA = root.CodexProductMetadata;
  const HELD_ZERO_STATE = root.PacePetsHeldZeroState;
  const REFRESH_CONTROL = root.PacePetsRefreshControl;
  const REFRESH_STATUS = root.CodexRefreshStatus;
  const USAGE_HISTORY = root.CodexUsageHistory;
  const USAGE_PERMISSIONS = root.PacePetsUsagePermissions;
  const USAGE_PROVIDER = root.CodexWeeklyUsage?.DEFAULT_USAGE_PROVIDER;
  const USAGE_SOURCE = root.PacePetsBackgroundUsageSource;
  const WEEKLY_USAGE = root.CodexWeeklyUsage;
  const SCHEDULE = root.PacePetsRefreshSchedule;
  const TRANSITION = root.PacePetsBackgroundTransitionRefresh;
  const REQUIRED_DEPENDENCIES = Object.freeze([
    BADGE_PRESENTATION,
    EXTENSION_STORAGE,
    HELD_ZERO_STATE,
    PRODUCT_METADATA,
    REFRESH_CONTROL,
    REFRESH_STATUS,
    SCHEDULE,
    TRANSITION,
    USAGE_HISTORY,
    USAGE_PERMISSIONS,
    USAGE_PROVIDER,
    USAGE_SOURCE,
    WEEKLY_USAGE,
  ]);
  if (!REQUIRED_DEPENDENCIES.every(Boolean)) {
    throw new Error(
      "Pace Pets refresh dependencies must load before background-refresh-runner.js.",
    );
  }

  const COOLDOWN_KEY = REFRESH_CONTROL.REFRESH_COOLDOWN_STORAGE_KEY;
  let lastRefreshState = REFRESH_STATUS.initialState();
  let scheduledRefresh = null;
  let usageDataGeneration = 0;

  function currentRefreshState() {
    return lastRefreshState;
  }

  function scheduledRefreshActive() {
    return scheduledRefresh?.generation === usageDataGeneration;
  }

  function isCurrentUsageDataGeneration(generation) {
    return generation === usageDataGeneration;
  }

  async function priorRefreshStatus(usageData, fallback = lastRefreshState) {
    return (await usageData.readRefreshStatus()) || fallback;
  }

  function evolvedHeldZeroStates(previousStatus, sample, badgeState) {
    return HELD_ZERO_STATE.nextHeldZeroStates(
      previousStatus?.heldZeroStates,
      sample.windows,
      badgeState.presentedStateKeysByWindow,
      badgeState.presentedAtMs,
    );
  }

  async function updatePaceBadgeFromHistory({
    clearWhenEmpty = false,
    refreshFailureBadge = false,
    refreshStatus = null,
  } = {}) {
    return USAGE_HISTORY.runUsageDataTransaction(async (usageData) => {
      const previousStatus = await priorRefreshStatus(
        usageData,
        refreshStatus || lastRefreshState,
      );
      if (previousStatus?.ok === false && previousStatus.refreshedAt) {
        if (refreshFailureBadge) {
          await presentFailureBadge();
        }
        return;
      }

      const history = await usageData.readHistory();
      const sample = USAGE_HISTORY.latestSample(history);
      if (!sample) {
        await BADGE_PRESENTATION.updateEmptyBadge({ clearWhenEmpty });
        return;
      }

      const badgeState = await BADGE_PRESENTATION.preparePaceBadge(
        sample.windows,
        history,
      );
      await BADGE_PRESENTATION.applyPaceBadge(badgeState);
      const presentationState = REFRESH_STATUS.statusWithBadgePresentation(
        previousStatus,
        {
          badgePaceRatio: badgeState.badgePaceRatio,
          badgeWindowKey: badgeState.windowKey,
          heldZeroStates: evolvedHeldZeroStates(
            previousStatus,
            sample,
            badgeState,
          ),
          sampleCount: history.samples.length,
        },
      );

      if (!presentationState) {
        return;
      }

      await usageData.writeRefreshStatus(presentationState);
      lastRefreshState = {
        ...presentationState,
        badgeWindowKey: badgeState.windowKey,
        badgePaceRatio: badgeState.badgePaceRatio,
      };
    });
  }

  async function refreshUsage(refreshGeneration) {
    const rawUsage = await USAGE_SOURCE.fetchUsageWithProvider(USAGE_PROVIDER);
    const payload = WEEKLY_USAGE.normalizeUsageWithProvider(
      rawUsage,
      USAGE_PROVIDER,
      { sourceMarkerKey: "background" },
    );
    return USAGE_HISTORY.runUsageDataTransaction(async (usageData) => {
      if (!isCurrentUsageDataGeneration(refreshGeneration)) {
        return lastRefreshState;
      }

      const { history, historyChanged, sample, stored, checkedAt } =
        await usageData.prepareUsageSnapshot(payload);
      const badgeState = await BADGE_PRESENTATION.preparePaceBadge(
        sample.windows,
        history,
      );
      const previousStatus = await priorRefreshStatus(usageData);
      if (!isCurrentUsageDataGeneration(refreshGeneration)) {
        return lastRefreshState;
      }

      const success = REFRESH_STATUS.successState({
        badgePaceRatio: badgeState.badgePaceRatio,
        badgeWindowKey: badgeState.windowKey,
        heldZeroStates: evolvedHeldZeroStates(
          previousStatus,
          sample,
          badgeState,
        ),
        refreshedAt: checkedAt,
        sampleCount: history.samples.length,
        stored,
        windows: sample.windows,
      });
      await usageData.writeRefreshStatus(success, {
        history: historyChanged ? history : undefined,
        badgeWindowKey: badgeState.selection.needsWrite
          ? badgeState.selection.windowKey
          : undefined,
      });
      if (!isCurrentUsageDataGeneration(refreshGeneration)) {
        return lastRefreshState;
      }
      lastRefreshState = success;
      await BADGE_PRESENTATION.applyPaceBadge(badgeState, {
        selectionPersisted: true,
      }).catch((error) => {
        console.warn("Could not update the Pace Pets badge:", error);
      });
      return lastRefreshState;
    });
  }

  function presentFailureBadge() {
    return BADGE_PRESENTATION.setBadge(
      "!",
      "#b42318",
      PRODUCT_METADATA.REFRESH_FAILED_TITLE,
    );
  }

  function recordRefreshFailure(error, refreshGeneration) {
    return USAGE_HISTORY.runUsageDataTransaction(async (usageData) => {
      if (!isCurrentUsageDataGeneration(refreshGeneration)) {
        return lastRefreshState;
      }

      const previousStatus = await priorRefreshStatus(usageData);
      lastRefreshState = REFRESH_STATUS.failureState(error, {
        heldZeroStates: previousStatus?.heldZeroStates,
      });
      await usageData
        .writeRefreshStatus(lastRefreshState)
        .catch((writeError) => {
          console.warn(
            "Could not store Codex usage refresh failure:",
            writeError,
          );
        });
      await presentFailureBadge().catch((error) => {
        console.warn("Could not update the Pace Pets badge:", error);
      });
      return lastRefreshState;
    });
  }

  async function scheduleUsageRefreshAt(when) {
    try {
      await chrome.alarms.create(SCHEDULE.USAGE_REFRESH_ALARM_NAME, {
        when,
        periodInMinutes: SCHEDULE.USAGE_REFRESH_PERIOD_MINUTES,
      });
    } catch (error) {
      console.warn("Could not schedule the next Codex usage check:", error);
    }
  }

  async function checkUsage(refreshGeneration) {
    if (!(await USAGE_PERMISSIONS.hasChatGptHostPermission())) {
      if (isCurrentUsageDataGeneration(refreshGeneration)) {
        await updatePaceBadgeFromHistory();
      }
      return { state: lastRefreshState };
    }

    const items = await EXTENSION_STORAGE.getLocal(COOLDOWN_KEY);
    if (!isCurrentUsageDataGeneration(refreshGeneration)) {
      return { state: lastRefreshState };
    }

    const startedAtMs = Date.now();
    const retryAt = REFRESH_CONTROL.refreshCooldownUntilMs(
      items[COOLDOWN_KEY],
      startedAtMs,
    );
    if (retryAt) {
      return { state: lastRefreshState, retryAt };
    }

    await EXTENSION_STORAGE.setLocal({
      [COOLDOWN_KEY]: new Date(
        startedAtMs + SCHEDULE.MIN_USAGE_REFRESH_INTERVAL_MS,
      ).toISOString(),
    });
    if (!isCurrentUsageDataGeneration(refreshGeneration)) {
      return { state: lastRefreshState };
    }

    let state;
    try {
      state = await refreshUsage(refreshGeneration);
    } finally {
      if (isCurrentUsageDataGeneration(refreshGeneration)) {
        await scheduleUsageRefreshAt(
          TRANSITION.nextUsageRefreshAt(state?.windows, startedAtMs),
        );
      }
    }
    return { state };
  }

  function runRefresh() {
    const refreshGeneration = usageDataGeneration;
    if (scheduledRefresh?.generation === refreshGeneration) {
      return scheduledRefresh.promise;
    }

    const refreshPromise = checkUsage(refreshGeneration)
      .catch(async (error) => {
        console.warn("Codex usage refresh failed:", error);
        return { state: await recordRefreshFailure(error, refreshGeneration) };
      })
      .finally(() => {
        if (scheduledRefresh?.promise === refreshPromise) {
          scheduledRefresh = null;
        }
      });

    scheduledRefresh = Object.freeze({
      generation: refreshGeneration,
      promise: refreshPromise,
    });
    return refreshPromise;
  }

  async function runScheduledRefresh() {
    const generation = usageDataGeneration;
    const { state, retryAt } = await runRefresh();
    if (retryAt && isCurrentUsageDataGeneration(generation)) {
      await scheduleUsageRefreshAt(retryAt);
    }
    return state;
  }

  async function runManualRefresh() {
    const generation = usageDataGeneration;
    const permitted = await USAGE_PERMISSIONS.hasChatGptHostPermission();
    if (!isCurrentUsageDataGeneration(generation)) {
      return REFRESH_CONTROL.refreshNowResponse(lastRefreshState);
    }
    if (!permitted) {
      const state = await recordRefreshFailure(
        USAGE_PERMISSIONS.chatGptAccessRequiredError(),
        generation,
      );
      return REFRESH_CONTROL.refreshNowResponse(state);
    }

    const { state, retryAt } = await runRefresh();
    return retryAt
      ? REFRESH_CONTROL.manualRefreshCooldownResponse(
          state,
          Math.max(0, retryAt - Date.now()),
        )
      : REFRESH_CONTROL.refreshNowResponse(state);
  }

  function runClearUsageData() {
    usageDataGeneration += 1;
    return USAGE_HISTORY.runUsageDataTransaction(async (usageData) => {
      const result = await usageData.clearUsageData();
      lastRefreshState = REFRESH_STATUS.initialState();
      await BADGE_PRESENTATION.updateEmptyBadge({ clearWhenEmpty: true }).catch(
        (error) => {
          console.warn("Could not clear the Pace Pets badge:", error);
        },
      );
      return result;
    });
  }

  root.PacePetsBackgroundRefreshRunner = Object.freeze({
    currentRefreshState,
    runClearUsageData,
    runManualRefresh,
    runScheduledRefresh,
    scheduledRefreshActive,
    updatePaceBadgeFromHistory,
  });
})(globalThis);
