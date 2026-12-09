(function attachPacePetsPaceStateData(root) {
  "use strict";

  const THEME_ASSETS = root.CodexThemeAssets;
  if (!THEME_ASSETS) {
    throw new Error("Codex theme assets must load before pace-logic.js.");
  }
  const SPECIAL_STATE_DATA = root.PacePetsPaceStateSpecialData;
  if (!SPECIAL_STATE_DATA) {
    throw new Error(
      "Pace state special data must load before pace-state-data.js.",
    );
  }
  const USAGE_VALUES = root.CodexUsageValues;
  if (!USAGE_VALUES) {
    throw new Error(
      "Codex usage value helpers must load before pace-logic.js.",
    );
  }

  const PACE_LEVEL_MAX = Object.freeze({
    criticalBehind: 0.25,
    wellBehind: 0.55,
    behind: 0.85,
    on: 1.15,
    ahead: 1.45,
    strongAhead: 1.75,
  });

  function rangeLabel(lower, upper) {
    return `Pace ${lower.toFixed(2)}-${upper.toFixed(2)}`;
  }

  function iconPart(part) {
    return Object.freeze({
      tag: part.tag,
      attrs: Object.freeze({ ...part.attrs }),
    });
  }

  function iconParts(parts) {
    return Object.freeze(parts.map(iconPart));
  }
  function paceState(state) {
    const stateIconParts = iconParts(state.iconParts);
    const copyByReason =
      state.copyByReason && typeof state.copyByReason === "object"
        ? Object.freeze({ ...state.copyByReason })
        : undefined;
    return Object.freeze({
      ...state,
      ...(copyByReason ? { copyByReason } : {}),
      favicon: Object.freeze({
        ...state.favicon,
        iconParts: iconParts(state.favicon.iconParts || state.iconParts),
      }),
      iconParts: stateIconParts,
    });
  }
  function paceStateGroup(key, stateKeys, displayStateKeys = stateKeys) {
    return Object.freeze({
      displayStateKeys: Object.freeze(displayStateKeys),
      key,
      stateKeys: Object.freeze(stateKeys),
    });
  }
  const PACE_STATES = Object.freeze({
    criticalBehind: paceState({
      key: "criticalBehind",
      className: "pace-critical-behind",
      title: "Brake hard!",
      copy: "Too much thrust for this window!",
      ratioLabel: `Pace < ${PACE_LEVEL_MAX.criticalBehind}`,
      badgeColor: "#b42318",
      favicon: { bg: "#fdf1f3", color: "#991b1b" },
      playfulImage: THEME_ASSETS.paceIconPathForState("criticalBehind"),
      iconParts: [
        {
          tag: "path",
          attrs: {
            d: "M7.9 2h8.2L22 7.9v8.2L16.1 22H7.9L2 16.1V7.9L7.9 2Z",
          },
        },
        { tag: "path", attrs: { d: "M15 9l-6 6" } },
        { tag: "path", attrs: { d: "m9 9 6 6" } },
      ],
    }),
    wellBehind: paceState({
      key: "wellBehind",
      className: "pace-well-behind",
      title: "Slow down",
      copy: "This pace is getting bumpy.",
      ratioLabel: rangeLabel(
        PACE_LEVEL_MAX.criticalBehind,
        PACE_LEVEL_MAX.wellBehind,
      ),
      badgeColor: "#c2410c",
      favicon: { bg: "#fbf2e9", color: "#c2410c" },
      playfulImage: THEME_ASSETS.paceIconPathForState("wellBehind"),
      iconParts: [
        {
          tag: "path",
          attrs: {
            d: "M10.3 4.3 3.4 16.2A2 2 0 0 0 5.1 19h13.8a2 2 0 0 0 1.7-2.8L13.7 4.3a2 2 0 0 0-3.4 0Z",
          },
        },
        { tag: "path", attrs: { d: "M12 9v4" } },
        { tag: "path", attrs: { d: "M12 16h.01" } },
      ],
    }),
    behind: paceState({
      key: "behind",
      className: "pace-behind",
      title: "Ease up",
      copy: "The window needs breathing room.",
      ratioLabel: rangeLabel(PACE_LEVEL_MAX.wellBehind, PACE_LEVEL_MAX.behind),
      badgeColor: "#b45309",
      favicon: { bg: "#fbf7e8", color: "#b45309" },
      playfulImage: THEME_ASSETS.paceIconPathForState("behind"),
      iconParts: [
        { tag: "circle", attrs: { cx: "12", cy: "12", r: "8" } },
        { tag: "path", attrs: { d: "M10 15V9" } },
        { tag: "path", attrs: { d: "M14 15V9" } },
      ],
    }),
    on: paceState({
      key: "on",
      className: "pace-on",
      title: "Keep pace",
      copy: "You\u2019re right on rhythm. So smooth.",
      ratioLabel: rangeLabel(PACE_LEVEL_MAX.behind, PACE_LEVEL_MAX.on),
      badgeColor: "#0f766e",
      favicon: { bg: "#edf5f3", color: "#0f766e" },
      playfulImage: THEME_ASSETS.paceIconPathForState("on"),
      iconParts: [
        { tag: "circle", attrs: { cx: "12", cy: "12", r: "8" } },
        { tag: "path", attrs: { d: "m8.5 12.5 2.5 2.5 4.5-5" } },
      ],
    }),
    ...Object.fromEntries(
      Object.entries(SPECIAL_STATE_DATA.specialPaceStates()).map(
        ([key, state]) => [key, paceState(state)],
      ),
    ),
    ahead: paceState({
      key: "ahead",
      className: "pace-ahead",
      title: "Pick up speed",
      copy: "This window has room to run.",
      ratioLabel: rangeLabel(PACE_LEVEL_MAX.on, PACE_LEVEL_MAX.ahead),
      badgeColor: "#15803d",
      favicon: { bg: "#eff7ef", color: "#15803d" },
      playfulImage: THEME_ASSETS.paceIconPathForState("ahead"),
      iconParts: [
        { tag: "path", attrs: { d: "M4 17 10 11l4 4 6-8" } },
        { tag: "path", attrs: { d: "M14 7h6v6" } },
      ],
    }),
    strongAhead: paceState({
      key: "strongAhead",
      className: "pace-strong-ahead",
      title: "Push harder",
      copy: "The headband means business.",
      ratioLabel: rangeLabel(PACE_LEVEL_MAX.ahead, PACE_LEVEL_MAX.strongAhead),
      badgeColor: "#166534",
      favicon: { bg: "#edf6ec", color: "#166534" },
      playfulImage: THEME_ASSETS.paceIconPathForState("strongAhead"),
      iconParts: [
        { tag: "path", attrs: { d: "M12 2v8" } },
        { tag: "path", attrs: { d: "m16 6-4-4-4 4" } },
        { tag: "path", attrs: { d: "M4 14c2.5-2 5-2 8 0s5.5 2 8 0" } },
        { tag: "path", attrs: { d: "M4 20c2.5-2 5-2 8 0s5.5 2 8 0" } },
      ],
    }),
    wellAhead: paceState({
      key: "wellAhead",
      className: "pace-well-ahead",
      title: "Sprint faster!",
      copy: "Full sprint conditions. Let it rip.",
      ratioLabel: `Pace > ${PACE_LEVEL_MAX.strongAhead}`,
      badgeColor: "#14532d",
      favicon: { bg: "#eef5e8", color: "#14532d" },
      playfulImage: THEME_ASSETS.paceIconPathForState("wellAhead"),
      iconParts: [
        { tag: "path", attrs: { d: "M13 2 4 14h7l-1 8 9-12h-7l1-8Z" } },
      ],
    }),
    muted: paceState({
      key: "muted",
      className: "pace-muted",
      title: "Waiting for usage",
      copy: "Waiting for usage.",
      ratioLabel: "Unavailable",
      badgeColor: "#64748b",
      favicon: { bg: "#f4f6f8", color: "#64748b" },
      playfulImage: "",
      iconParts: [
        { tag: "circle", attrs: { cx: "12", cy: "12", r: "8" } },
        { tag: "path", attrs: { d: "M12 8v4" } },
        { tag: "path", attrs: { d: "M12 16h.01" } },
      ],
    }),
  });
  const PACE_STATES_BY_CLASS = Object.freeze(
    Object.fromEntries(
      Object.values(PACE_STATES).map((state) => [state.className, state]),
    ),
  );
  const PACE_CLASS_NAMES = Object.freeze(Object.keys(PACE_STATES_BY_CLASS));
  const PACE_LEVEL_STATE_KEYS = Object.freeze([
    "criticalBehind",
    "wellBehind",
    "behind",
    "on",
    "ahead",
    "strongAhead",
    "wellAhead",
  ]);
  const PACE_PERFECT_STATE_KEYS = Object.freeze([
    "sync",
    "perfectZero",
    "singularity",
    "bigBang",
  ]);
  const PACE_IMPERFECT_STATE_KEYS = Object.freeze(["splat", "nothingness"]);
  const PACE_STATE_GROUPS = Object.freeze([
    paceStateGroup(
      "paceLevels",
      PACE_LEVEL_STATE_KEYS,
      [...PACE_LEVEL_STATE_KEYS].reverse(),
    ),
    paceStateGroup("perfectStates", PACE_PERFECT_STATE_KEYS),
    paceStateGroup("imperfectStates", PACE_IMPERFECT_STATE_KEYS),
  ]);
  const PACE_STATE_GROUPS_BY_KEY = Object.freeze(
    Object.fromEntries(PACE_STATE_GROUPS.map((group) => [group.key, group])),
  );
  const PACE_LEGEND_STATE_KEYS = Object.freeze([
    "wellAhead",
    "on",
    "behind",
    "strongAhead",
    "bigBang",
    "sync",
    "wellBehind",
    "ahead",
    "perfectZero",
    "criticalBehind",
  ]);
  const DEFAULT_BADGE_COLORS = Object.freeze(
    Object.fromEntries(
      Object.values(PACE_STATES).map((state) => [state.key, state.badgeColor]),
    ),
  );

  root.PacePetsPaceStateData = Object.freeze({
    DEFAULT_BADGE_COLORS,
    PACE_CLASS_NAMES,
    PACE_IMPERFECT_STATE_KEYS,
    PACE_LEGEND_STATE_KEYS,
    PACE_LEVEL_MAX,
    PACE_LEVEL_STATE_KEYS,
    PACE_PERFECT_STATE_KEYS,
    PACE_STATE_GROUPS,
    PACE_STATE_GROUPS_BY_KEY,
    PACE_STATES,
    PACE_STATES_BY_CLASS,
  });
})(globalThis);
