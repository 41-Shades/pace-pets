(() => {
  "use strict";

  const BIG_BANG_RENDERER =
    globalThis.PacePetsDashboardBigBangTransitionRenderer;
  const DATA = globalThis.PacePetsDashboardPaceData;
  const DASHBOARD_PREFERENCES = globalThis.PacePetsDashboardPreferences;
  const PREVIEW_ACTION_REGISTRY = globalThis.PacePetsDevPreviewActionRegistry;
  const PREVIEW_BROKER = globalThis.PacePetsDashboardDevPreviewBroker;
  const SINGULARITY_RENDERER =
    globalThis.PacePetsDashboardSingularityTransitionRenderer;
  const Controller = globalThis.PacePetsDashboardPaceController;
  if (
    !BIG_BANG_RENDERER ||
    !DATA ||
    !DASHBOARD_PREFERENCES ||
    !PREVIEW_ACTION_REGISTRY ||
    !PREVIEW_BROKER ||
    !SINGULARITY_RENDERER ||
    !Controller
  ) {
    throw new Error(
      "Pace, preferences, and special transition helpers must load before transition methods.",
    );
  }

  const TRANSITION_DEFINITIONS = Object.freeze({
    bigBang: Object.freeze({
      audioTimeline: "bigBang",
      key: "bigBang",
      logName: "Big Bang",
      renderer: BIG_BANG_RENDERER,
      stateKey: DATA.PACE_STATES.bigBang.key,
    }),
    singularity: Object.freeze({
      key: "singularity",
      logName: "Singularity",
      renderer: SINGULARITY_RENDERER,
      stateKey: DATA.PACE_STATES.singularity.key,
    }),
  });
  const BIG_BANG_REPLAY_PREVIEW = PREVIEW_ACTION_REGISTRY.controlForAction(
    PREVIEW_ACTION_REGISTRY.ACTION_KEYS.bigBangReplay,
  );

  function motionPreferenceEnabled() {
    return DASHBOARD_PREFERENCES.motionPreferenceEnabled();
  }

  function transitionState(controller, definition) {
    if (!controller.specialTransitions) {
      controller.specialTransitions = {};
    }
    if (!controller.specialTransitions[definition.key]) {
      const legacyPrefix =
        definition.key === TRANSITION_DEFINITIONS.singularity.key
          ? "singularityTransition"
          : "bigBangTransition";
      controller.specialTransitions[definition.key] = {
        inFlight: Boolean(controller[`${legacyPrefix}InFlight`]),
        pending: Boolean(controller[`${legacyPrefix}Pending`]),
        audio: null,
        runId: controller[`${legacyPrefix}RunId`] || 0,
        scene: controller[`${legacyPrefix}Scene`] || null,
        useStartupAudioOutcome: false,
        waitedForAudio: false,
      };
    }
    if (!("audio" in controller.specialTransitions[definition.key])) {
      controller.specialTransitions[definition.key].audio = null;
    }
    return controller.specialTransitions[definition.key];
  }

  function syncLegacyTransitionState(controller, definition, state) {
    if (definition.key === TRANSITION_DEFINITIONS.bigBang.key) {
      controller.bigBangTransitionInFlight = state.inFlight;
      controller.bigBangTransitionPending = state.pending;
      controller.bigBangTransitionRunId = state.runId;
      controller.bigBangTransitionScene = state.scene;
      return;
    }

    if (definition.key !== TRANSITION_DEFINITIONS.singularity.key) {
      return;
    }

    controller.singularityTransitionInFlight = state.inFlight;
    controller.singularityTransitionPending = state.pending;
    controller.singularityTransitionRunId = state.runId;
    controller.singularityTransitionScene = state.scene;
  }

  const isTransitionState = (definition, state) =>
    state?.key === definition.stateKey;

  function hasOtherTransitionInFlight(controller, definition) {
    return Object.values(TRANSITION_DEFINITIONS).some((otherDefinition) => {
      if (otherDefinition.key === definition.key) {
        return false;
      }

      return transitionState(controller, otherDefinition).inFlight;
    });
  }

  function currentPaceState(controller) {
    return controller.paceStateForClassName(controller.currentPaceLevel());
  }

  function restoreBigBangPageBackground(controller, details = {}) {
    const { revealDurationMs } = details || {};
    if (
      !isTransitionState(
        TRANSITION_DEFINITIONS.bigBang,
        currentPaceState(controller),
      )
    ) {
      return;
    }

    controller.setPerfectZeroPageBackgroundActive?.(true, {
      bigBangRevealFadeDurationMs: revealDurationMs,
      featuredIconPlanet: false,
    });
  }

  function transitionRendererOptions(controller, definition) {
    const options = { motionDisabled: !motionPreferenceEnabled() };
    if (definition.key === TRANSITION_DEFINITIONS.singularity.key) {
      return {
        ...options,
        checkerboardRevealWhiteTransparent:
          controller.getCurrentCheckerboardRevealWhiteTransparent?.() === true,
      };
    }

    if (definition.key !== TRANSITION_DEFINITIONS.bigBang.key) {
      return options;
    }

    return {
      ...options,
      onCanvasCoverEnd: (details) =>
        restoreBigBangPageBackground(controller, details),
      onCanvasCoverStart: () => {
        controller.stopPerfectZeroPageBackgroundScene?.();
        controller.perfectZeroEclipseIconController?.()?.setCovered(true);
      },
      onDashboardVisible: () =>
        controller.perfectZeroEclipseIcon?.setCovered(false),
    };
  }

  function playTransitionAudio(controller, definition, rendererOptions) {
    if (!definition.audioTimeline || rendererOptions.motionDisabled) {
      return null;
    }

    return controller.transitionAudio?.playTimeline(definition.audioTimeline);
  }

  function stopTransitionAudio(transition, { fadeOutMs = 300 } = {}) {
    transition.audio?.stop?.({ fadeOutMs });
    transition.audio = null;
  }

  function stopTransition(controller, definition, { fadeOutMs = 300 } = {}) {
    const state = transitionState(controller, definition);
    state.runId += 1;
    stopTransitionAudio(state, { fadeOutMs });
    state.scene?.stop();
    state.scene = null;
    state.inFlight = false;
    state.pending = false;
    state.useStartupAudioOutcome = false;
    state.waitedForAudio = false;
    syncLegacyTransitionState(controller, definition, state);
  }

  function queueTransitionIfUnavailable(controller, definition) {
    const waitingForAudio =
      controller.specialTransitionAudioReady?.() === false;
    const waitingForDashboard =
      controller.specialTransitionStateReady?.() === false;
    if (!document.hidden && !waitingForAudio && !waitingForDashboard) {
      return false;
    }

    const transition = transitionState(controller, definition);
    transition.pending = true;
    if (waitingForAudio) {
      transition.waitedForAudio = true;
    }
    syncLegacyTransitionState(controller, definition, transition);
    return true;
  }

  function startupAudioAllowed(controller, transition) {
    const required =
      transition.waitedForAudio ||
      transition.useStartupAudioOutcome ||
      controller.specialTransitionUsesStartupAudioOutcome?.() === true;
    transition.useStartupAudioOutcome = false;
    transition.waitedForAudio = false;
    return !required || controller.specialTransitionAudioAllowed?.() !== false;
  }

  function updateTransitionState(controller, definition, previousState, state) {
    const transition = transitionState(controller, definition);
    if (!isTransitionState(definition, state)) {
      if (transition.inFlight) {
        // Let terminal reveals expose the latest dashboard DOM state.
        transition.pending = false;
        syncLegacyTransitionState(controller, definition, transition);
        return;
      }

      stopTransition(controller, definition);
      return;
    }

    if (isTransitionState(definition, previousState) || transition.inFlight) {
      return;
    }

    if (hasOtherTransitionInFlight(controller, definition)) {
      transition.pending =
        definition === TRANSITION_DEFINITIONS.bigBang &&
        motionPreferenceEnabled();
      syncLegacyTransitionState(controller, definition, transition);
      return;
    }

    transition.useStartupAudioOutcome =
      controller.specialTransitionUsesStartupAudioOutcome?.() === true;
    if (queueTransitionIfUnavailable(controller, definition)) {
      return;
    }

    playTransition(controller, definition).catch((error) => {
      console.warn(`Pace Pets ${definition.logName} transition failed:`, error);
    });
  }

  function playPendingTransition(controller, definition) {
    const transition = transitionState(controller, definition);
    if (
      !transition.pending ||
      transition.inFlight ||
      hasOtherTransitionInFlight(controller, definition) ||
      !isTransitionState(definition, currentPaceState(controller))
    ) {
      return;
    }
    if (queueTransitionIfUnavailable(controller, definition)) {
      return;
    }

    transition.pending = false;
    syncLegacyTransitionState(controller, definition, transition);
    playTransition(controller, definition).catch((error) => {
      console.warn(`Pace Pets ${definition.logName} transition failed:`, error);
    });
  }

  async function playTransition(controller, definition) {
    const transition = transitionState(controller, definition);
    if (queueTransitionIfUnavailable(controller, definition)) {
      return false;
    }

    const runId = transition.runId + 1;
    transition.runId = runId;
    transition.inFlight = true;
    transition.pending = false;

    const rendererOptions = transitionRendererOptions(controller, definition);
    let completed = false;
    try {
      transition.scene = definition.renderer.create(rendererOptions);
      if (startupAudioAllowed(controller, transition)) {
        transition.audio = playTransitionAudio(
          controller,
          definition,
          rendererOptions,
        );
      }
      syncLegacyTransitionState(controller, definition, transition);
      completed = await transition.scene.play();
    } finally {
      if (transition.runId === runId) {
        if (completed === false) {
          stopTransitionAudio(transition);
        }
        transition.scene = null;
        transition.inFlight = false;
        syncLegacyTransitionState(controller, definition, transition);
        if (
          definition === TRANSITION_DEFINITIONS.singularity &&
          motionPreferenceEnabled()
        ) {
          playPendingTransition(controller, TRANSITION_DEFINITIONS.bigBang);
        }
      }
    }
  }

  Object.assign(Controller.prototype, {
    replayBigBangTransition() {
      const definition = TRANSITION_DEFINITIONS.bigBang;
      if (globalThis.document?.hidden === true) {
        return {
          ok: false,
          message: "Open the dashboard tab before replaying Big Bang.",
        };
      }
      if (!motionPreferenceEnabled()) {
        return {
          ok: false,
          message: "Turn motion on before replaying Big Bang.",
        };
      }
      if (!isTransitionState(definition, currentPaceState(this))) {
        return {
          ok: false,
          message: BIG_BANG_REPLAY_PREVIEW.fallbackErrorMessage,
        };
      }
      if (hasOtherTransitionInFlight(this, definition)) {
        return {
          ok: false,
          message:
            "Wait for the current special transition to finish before replaying Big Bang.",
        };
      }

      stopTransition(this, definition);
      playTransition(this, definition).catch((error) => {
        console.warn("Pace Pets Big Bang replay failed:", error);
      });
      return { ok: true };
    },

    bindBigBangReplayRequests() {
      if (this.bigBangReplayRequestsBound) {
        return;
      }

      this.bigBangReplayRequestsBound = true;
      PREVIEW_BROKER.registerHandler(
        PREVIEW_ACTION_REGISTRY.ACTION_KEYS.bigBangReplay,
        () => this.replayBigBangTransition(),
      );
    },

    settleHiddenSpecialTransitions() {
      if (transitionState(this, TRANSITION_DEFINITIONS.singularity).inFlight) {
        stopTransition(this, TRANSITION_DEFINITIONS.bigBang, { fadeOutMs: 0 });
      }
      for (const definition of Object.values(TRANSITION_DEFINITIONS)) {
        const state = transitionState(this, definition);
        if (state.inFlight || state.scene || state.audio) {
          stopTransition(this, definition, { fadeOutMs: 0 });
        }
      }
    },

    stopSpecialTransitions() {
      for (const definition of Object.values(TRANSITION_DEFINITIONS)) {
        stopTransition(this, definition);
      }
    },

    updateSpecialTransitionState(previousState, state) {
      for (const definition of Object.values(TRANSITION_DEFINITIONS)) {
        updateTransitionState(this, definition, previousState, state);
      }
    },

    playPendingSpecialTransition() {
      for (const definition of Object.values(TRANSITION_DEFINITIONS)) {
        playPendingTransition(this, definition);
      }
    },

    updateSingularityTransitionState(previousState, state) {
      updateTransitionState(
        this,
        TRANSITION_DEFINITIONS.singularity,
        previousState,
        state,
      );
    },

    playSingularityTransition() {
      return playTransition(this, TRANSITION_DEFINITIONS.singularity);
    },
  });
})();
