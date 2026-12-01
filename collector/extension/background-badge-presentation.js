(function attachPacePetsBackgroundBadgePresentation(root) {
  "use strict";

  const PRODUCT_METADATA = root.CodexProductMetadata;
  const USAGE_WINDOWS = root.CodexUsageWindows;
  const EXTENSION_STORAGE = root.CodexExtensionStorage;
  const BACKGROUND_LOGIC = root.PacePetsBackgroundLogic;
  const DEVELOPER_OPTIONS = root.PacePetsDeveloperOptions;
  const PACE_LOGIC = root.PacePetsLogic;
  const PREVIEW_CONTROL = root.PacePetsPreviewControl;
  if (
    !PRODUCT_METADATA ||
    !USAGE_WINDOWS ||
    !EXTENSION_STORAGE ||
    !BACKGROUND_LOGIC ||
    !DEVELOPER_OPTIONS ||
    !PACE_LOGIC ||
    !PREVIEW_CONTROL
  ) {
    throw new Error(
      "Background badge dependencies must load before background-badge-presentation.js.",
    );
  }

  const BADGE_WINDOW_STORAGE_KEY = USAGE_WINDOWS.BADGE_WINDOW_STORAGE_KEY;
  const DEVELOPER_OPTIONS_STORAGE_KEY = DEVELOPER_OPTIONS.STORAGE_KEY;

  async function presentBadge(
    text,
    color,
    title = PRODUCT_METADATA.ACTION_DEFAULT_TITLE,
  ) {
    await chrome.action.setBadgeText({ text });
    await chrome.action.setBadgeBackgroundColor({ color });
    await chrome.action.setTitle({ title });
  }

  async function clearBadge() {
    await presentBadge(
      "",
      PACE_LOGIC.DEFAULT_BADGE_COLORS.muted,
      PRODUCT_METADATA.ACTION_DEFAULT_TITLE,
    );
  }

  async function setBadge(
    text,
    color,
    title = PRODUCT_METADATA.ACTION_DEFAULT_TITLE,
    { developerOptions = null } = {},
  ) {
    const options = developerOptions || (await readDeveloperOptions());
    if (options.badgeHidden) {
      await clearBadge();
      return;
    }

    await presentBadge(text, color, title);
  }

  async function readBadgeWindowSelection(windows) {
    try {
      const items = await EXTENSION_STORAGE.getLocal(BADGE_WINDOW_STORAGE_KEY);
      const rawWindowKey = items[BADGE_WINDOW_STORAGE_KEY];
      const storedWindowKey = BACKGROUND_LOGIC.selectedBadgeWindowKeyFromItems(
        items,
        BADGE_WINDOW_STORAGE_KEY,
      );
      const selectedWindowKey = USAGE_WINDOWS.firstAvailableWindowKey(
        windows,
        storedWindowKey,
      );
      return {
        windowKey: selectedWindowKey,
        needsWrite:
          rawWindowKey !== selectedWindowKey &&
          USAGE_WINDOWS.availableWindowKeys(windows).length > 0,
      };
    } catch (error) {
      console.warn("Could not resolve badge window preference:", error);
      return {
        windowKey: USAGE_WINDOWS.firstAvailableWindowKey(
          windows,
          BACKGROUND_LOGIC.DEFAULT_BADGE_WINDOW_KEY,
        ),
        needsWrite: false,
      };
    }
  }

  async function persistBadgeWindowSelection(selection) {
    if (selection.needsWrite) {
      await EXTENSION_STORAGE.setLocal({
        [BADGE_WINDOW_STORAGE_KEY]: selection.windowKey,
      }).catch((error) => {
        console.warn("Could not store the badge window preference:", error);
      });
    }
  }

  async function selectedBadgeWindowKey(windows = {}) {
    const selection = await readBadgeWindowSelection(windows);
    await persistBadgeWindowSelection(selection);
    return selection.windowKey;
  }

  async function readDeveloperOptions() {
    try {
      const items = await EXTENSION_STORAGE.getLocal(
        DEVELOPER_OPTIONS_STORAGE_KEY,
      );
      return DEVELOPER_OPTIONS.developerOptionsFromStorageItems(items);
    } catch (error) {
      console.warn("Could not read developer options:", error);
      return DEVELOPER_OPTIONS.normalizeDeveloperOptions(null);
    }
  }

  function forcedBadgeState(developerOptions) {
    return PREVIEW_CONTROL.forcedBadgeState(
      developerOptions.forcedPaceStateKey,
      {
        brakeIntensityPreview: developerOptions.brakeIntensityPreview,
        sprintIntensityPreview: developerOptions.sprintIntensityPreview,
      },
    );
  }

  async function preparePaceBadge(windows, history = null, atMs = Date.now()) {
    const developerOptions = await readDeveloperOptions();
    const selection = await readBadgeWindowSelection(windows);
    const badgeDisplay = BACKGROUND_LOGIC.badgeDisplayForWindows({
      atMs,
      criticalBadgeWindow: developerOptions.criticalBadgeWindow,
      forcedBadgeState: forcedBadgeState(developerOptions),
      history,
      preferredWindowKey: selection.windowKey,
      windows,
    });

    return {
      ...badgeDisplay,
      developerOptions,
      presentedAtMs: atMs,
      selection,
    };
  }

  async function applyPaceBadge(badge, { selectionPersisted = false } = {}) {
    if (!selectionPersisted) {
      await persistBadgeWindowSelection(badge.selection);
    }
    await setBadge(badge.badgeText, badge.badgeColor, badge.title, badge);
  }

  async function updateEmptyBadge({ clearWhenEmpty = false } = {}) {
    const developerOptions = await readDeveloperOptions();
    if (developerOptions.criticalBadgeWindow) {
      await applyPaceBadge(await preparePaceBadge({}));
      return;
    }

    const forcedState = forcedBadgeState(developerOptions);
    if (forcedState) {
      await setBadge(
        forcedState.badgeText,
        forcedState.badgeColor,
        PRODUCT_METADATA.stateOverrideBadgeTitle({
          badgeText: forcedState.badgeText,
          title: forcedState.state.title,
        }),
        { developerOptions },
      );
      return;
    }

    if (developerOptions.badgeHidden || clearWhenEmpty) {
      await clearBadge();
    }
  }

  root.PacePetsBackgroundBadgePresentation = Object.freeze({
    applyPaceBadge,
    preparePaceBadge,
    selectedBadgeWindowKey,
    setBadge,
    updateEmptyBadge,
  });
})(globalThis);
