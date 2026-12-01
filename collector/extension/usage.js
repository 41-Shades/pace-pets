(function attachCodexWeeklyUsage(root) {
  "use strict";

  const USAGE_WINDOWS = root.CodexUsageWindows;
  if (!USAGE_WINDOWS) {
    throw new Error("Codex usage window contract must load before usage.js.");
  }
  const USAGE_VALUES = root.CodexUsageValues;
  if (!USAGE_VALUES) {
    throw new Error("Codex usage value helpers must load before usage.js.");
  }
  const USAGE_INTEGRATION_ADAPTERS = root.CodexUsageIntegrationAdapters;
  if (!USAGE_INTEGRATION_ADAPTERS) {
    throw new Error(
      "Codex usage integration adapters must load before usage.js.",
    );
  }
  const USAGE_PROVIDERS = root.CodexUsageProviders;
  if (!USAGE_PROVIDERS) {
    throw new Error("Codex usage providers must load before usage.js.");
  }

  const DEFAULT_USAGE_PROVIDER = USAGE_PROVIDERS.DEFAULT_USAGE_PROVIDER;
  const USAGE_ENDPOINT = DEFAULT_USAGE_PROVIDER.usageEndpoint;
  const WINDOW_SPECS = USAGE_WINDOWS.WINDOW_SPECS;
  const DEFAULT_USAGE_ADAPTER = DEFAULT_USAGE_PROVIDER.adapter;
  const UNSUPPORTED_USAGE_MESSAGE =
    "ChatGPT usage response changed; Pace Pets needs an update.";
  const { RELATIVE_RESET_PRECISION_MS } = USAGE_VALUES;
  const { dateMs, numberFrom, percentComplement, percentFrom } = USAGE_VALUES;

  function valueFrom(object, key) {
    return object && Object.prototype.hasOwnProperty.call(object, key)
      ? object[key]
      : null;
  }

  function valueAtPath(object, rawPath) {
    return rawPath.reduce(
      (cursor, key) =>
        cursor && typeof cursor === "object" ? valueFrom(cursor, key) : null,
      object,
    );
  }

  function firstValueAtPaths(object, rawPaths) {
    for (const rawPath of rawPaths) {
      const value = valueAtPath(object, rawPath);
      if (value && typeof value === "object") {
        return value;
      }
    }
    return null;
  }

  function firstValueFromKeys(object, keys, parse = (value) => value) {
    for (const key of keys) {
      const value = parse(valueFrom(object, key));
      if (value !== null) {
        return value;
      }
    }
    return null;
  }

  function validTimestampMs(ms) {
    const timestamp = new Date(ms).getTime();
    return Number.isFinite(timestamp) ? timestamp : null;
  }

  function resetNumber(value) {
    return typeof value === "number" ||
      (typeof value === "string" && value.trim())
      ? numberFrom(value)
      : null;
  }

  function epochMs(value) {
    const numeric = resetNumber(value);
    if (numeric !== null) {
      return validTimestampMs(
        numeric < 1000000000000 ? numeric * 1000 : numeric,
      );
    }

    return typeof value === "string" ? dateMs(value) : null;
  }

  function deterministicRelativeResetMs(value, observedAtMs) {
    const relativeSeconds = resetNumber(value);
    if (relativeSeconds === null) {
      return null;
    }
    const estimatedResetMs = observedAtMs + relativeSeconds * 1000;
    const roundToBoundary = relativeSeconds > 0 ? Math.ceil : Math.floor;
    return validTimestampMs(
      roundToBoundary(estimatedResetMs / RELATIVE_RESET_PRECISION_MS) *
        RELATIVE_RESET_PRECISION_MS,
    );
  }

  function resetMsFrom(windowData, adapter, observedAtMs) {
    return (
      firstValueFromKeys(windowData, adapter.resetAtKeys, epochMs) ??
      firstValueFromKeys(windowData, adapter.resetAfterSecondsKeys, (value) =>
        deterministicRelativeResetMs(value, observedAtMs),
      )
    );
  }

  function durationMinutesFrom(windowData, adapter) {
    const minutes = numberFrom(
      firstValueFromKeys(windowData, adapter.durationMinutesKeys),
    );
    if (minutes !== null) {
      return Math.round(minutes);
    }

    const seconds = numberFrom(
      firstValueFromKeys(windowData, adapter.durationSecondsKeys),
    );
    return seconds === null ? null : Math.round(seconds / 60);
  }

  function remainingPercentFrom(windowData, adapter) {
    const explicitRemaining = percentFrom(
      firstValueFromKeys(windowData, adapter.remainingPercentKeys),
    );
    if (explicitRemaining !== null) {
      return explicitRemaining;
    }

    return percentComplement(
      firstValueFromKeys(windowData, adapter.usedPercentKeys),
    );
  }

  function displayResetTime(resetMs) {
    return new Intl.DateTimeFormat(undefined, {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(resetMs));
  }

  function normalizedWindow(windowData, spec) {
    return {
      remainingPercent: windowData.remainingPercent,
      resetsAt: new Date(windowData.resetMs).toISOString(),
      resetsAtText: displayResetTime(windowData.resetMs),
      windowMinutes: spec.durationMinutes,
    };
  }

  function windowSpecForDuration(durationMinutes) {
    return (
      Object.values(WINDOW_SPECS).find(
        (spec) => spec.durationMinutes === durationMinutes,
      ) || null
    );
  }

  function normalizeRawWindow(windowData, adapter, observedAtMs) {
    if (!windowData || typeof windowData !== "object") {
      return null;
    }

    const remainingPercent = remainingPercentFrom(windowData, adapter);
    const resetMs = resetMsFrom(windowData, adapter, observedAtMs);
    const durationMinutes = durationMinutesFrom(windowData, adapter);
    const spec = windowSpecForDuration(durationMinutes);
    if (!spec || remainingPercent === null || resetMs === null) {
      return null;
    }

    return {
      window: normalizedWindow({ remainingPercent, resetMs }, spec),
      windowKey: spec.key,
    };
  }

  function collectRawWindowCandidates(
    value,
    path,
    candidates,
    depth,
    maxDepth,
  ) {
    if (!value || typeof value !== "object" || depth > maxDepth) {
      return;
    }

    candidates.push({
      path: path.join("."),
      rawWindow: value,
    });

    for (const [key, child] of Object.entries(value)) {
      if (child && typeof child === "object") {
        collectRawWindowCandidates(
          child,
          path.concat(key),
          candidates,
          depth + 1,
          maxDepth,
        );
      }
    }
  }

  function windowPathMatches(candidate, adapter) {
    return adapter.candidatePathPattern?.test(candidate.path) || false;
  }

  function chooseMatchingCandidate(
    candidates,
    adapter,
    selectionState,
    observedAtMs,
  ) {
    for (const candidate of candidates) {
      if (
        selectionState.usedCandidates.has(candidate) ||
        !windowPathMatches(candidate, adapter)
      ) {
        continue;
      }

      const classified = normalizeRawWindow(
        candidate.rawWindow,
        adapter,
        observedAtMs,
      );
      if (classified && !selectionState.windows[classified.windowKey]) {
        return {
          candidate,
          ...classified,
        };
      }
    }

    return null;
  }

  function candidateWindowAdapters(adapter) {
    return adapter.candidateWindowKeyOrder
      .map((windowKey) =>
        adapter.windows.find(
          (windowAdapter) => windowAdapter.windowKey === windowKey,
        ),
      )
      .filter(Boolean);
  }

  function normalizeCandidateWindows(rawUsage, adapter, windows, observedAtMs) {
    if (!adapter.candidateMaxDepth) {
      return;
    }

    const candidates = [];
    collectRawWindowCandidates(
      rawUsage,
      [],
      candidates,
      0,
      adapter.candidateMaxDepth,
    );
    const eligibleCandidates = candidates.filter(
      (candidate) =>
        !adapter.candidatePathExclusionPattern?.test(candidate.path),
    );
    const usedCandidates = new Set();
    const selectionState = { usedCandidates, windows };

    for (const windowAdapter of candidateWindowAdapters(adapter)) {
      const selected = chooseMatchingCandidate(
        eligibleCandidates,
        windowAdapter,
        selectionState,
        observedAtMs,
      );
      if (selected) {
        usedCandidates.add(selected.candidate);
        windows[selected.windowKey] = selected.window;
      }
    }
  }

  function normalizeUsageWithAdapter(
    rawUsage,
    adapter = DEFAULT_USAGE_ADAPTER,
    { source = DEFAULT_USAGE_PROVIDER.sourceMarkers.normalizedUsage } = {},
  ) {
    const windows = {};
    const observedAtMs = Date.now();

    for (const windowAdapter of adapter.windows) {
      const classified = normalizeRawWindow(
        firstValueAtPaths(rawUsage, windowAdapter.rawPaths),
        windowAdapter,
        observedAtMs,
      );
      if (classified && !windows[classified.windowKey]) {
        windows[classified.windowKey] = classified.window;
      }
    }

    normalizeCandidateWindows(rawUsage, adapter, windows, observedAtMs);

    if (!Object.keys(windows).length) {
      throw new Error(UNSUPPORTED_USAGE_MESSAGE);
    }

    return {
      windows,
      source,
    };
  }

  function sourceMarkerForProvider(provider, sourceMarkerKey) {
    return (
      provider?.sourceMarkers?.[sourceMarkerKey] ||
      provider?.sourceMarkers?.normalizedUsage ||
      DEFAULT_USAGE_PROVIDER.sourceMarkers.normalizedUsage
    );
  }

  function normalizeUsageWithProvider(
    rawUsage,
    provider = DEFAULT_USAGE_PROVIDER,
    { sourceMarkerKey = "normalizedUsage" } = {},
  ) {
    return normalizeUsageWithAdapter(rawUsage, provider.adapter, {
      source: sourceMarkerForProvider(provider, sourceMarkerKey),
    });
  }

  function normalizeWhamUsage(rawUsage) {
    return normalizeUsageWithProvider(rawUsage, DEFAULT_USAGE_PROVIDER);
  }

  root.CodexWeeklyUsage = {
    DEFAULT_USAGE_PROVIDER,
    RELATIVE_RESET_PRECISION_MS,
    USAGE_ENDPOINT,
    BADGE_WINDOW_STORAGE_KEY: USAGE_WINDOWS.BADGE_WINDOW_STORAGE_KEY,
    WEEK_MINUTES: USAGE_WINDOWS.WEEK_MINUTES,
    FIVE_HOUR_MINUTES: USAGE_WINDOWS.FIVE_HOUR_MINUTES,
    normalizeUsageWithAdapter,
    normalizeUsageWithProvider,
    normalizeWhamUsage,
  };
})(globalThis);
