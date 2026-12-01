import fs from "node:fs";
import vm from "node:vm";

import { describe, expect, it } from "vitest";

const methodsSource = fs.readFileSync(
  new URL(
    "../collector/extension/dashboard-reset-exhausted-methods.js",
    import.meta.url,
  ),
  "utf8",
);

const motionSource = fs.readFileSync(
  new URL(
    "../collector/extension/dashboard-reset-exhausted-arm-motion.js",
    import.meta.url,
  ),
  "utf8",
);

function createTimerController() {
  let nextId = 1;
  const timers = new Map();
  const frames = new Map();
  return {
    activeTimer(id) {
      return timers.has(id);
    },
    activeTimerCount() {
      return timers.size;
    },
    clearFrame(id) {
      frames.delete(id);
    },
    clearTimer(id) {
      timers.delete(id);
    },
    runFrame(id, now = 0) {
      const callback = frames.get(id);
      frames.delete(id);
      callback(now);
    },
    runTimer(id) {
      const callback = timers.get(id);
      timers.delete(id);
      callback();
    },
    setFrame(callback) {
      const id = nextId;
      nextId += 1;
      frames.set(id, callback);
      return id;
    },
    setTimer(callback) {
      const id = nextId;
      nextId += 1;
      timers.set(id, callback);
      return id;
    },
  };
}

function createHarness({ splatCurrent = false } = {}) {
  const timerController = createTimerController();
  const armPath = {
    attributes: [],
    setAttribute(name, value) {
      this.attributes.push([name, value]);
    },
  };
  const context = vm.createContext({
    PacePetsDashboardApp: function PacePetsDashboardApp() {},
    PacePetsDashboardPaceData: {
      PACE_STATES: {
        on: { key: "on" },
        splat: { className: "pace-splat", key: "splat" },
      },
    },
    performance: { now: () => 0 },
    PacePetsResetExhaustedFigure: {
      createFigure() {
        return {
          hidden: true,
          isConnected: false,
          querySelector(selector) {
            return selector === ".reset-exhausted-free-arm" ? armPath : null;
          },
          remove() {
            this.isConnected = false;
          },
        };
      },
      createMessage() {
        return {
          hidden: true,
          isConnected: false,
          remove() {
            this.isConnected = false;
          },
        };
      },
    },
    window: {
      cancelAnimationFrame(id) {
        timerController.clearFrame(id);
      },
      clearTimeout(id) {
        timerController.clearTimer(id);
      },
      requestAnimationFrame(callback) {
        return timerController.setFrame(callback);
      },
      setTimeout(callback, delay) {
        return timerController.setTimer(callback, delay);
      },
    },
  });
  vm.runInContext(motionSource, context);
  vm.runInContext(methodsSource, context);

  const card = {
    classList: {
      remove() {},
      toggle() {},
    },
    ownerDocument: {},
    append(...nodes) {
      nodes.forEach((node) => {
        node.isConnected = true;
      });
    },
  };
  const app = Object.assign(
    Object.create(context.PacePetsDashboardApp.prototype),
    {
      currentResetExhaustedPreview: true,
      currentResetExhaustedSplatActive: false,
      elements: {
        paceCard: {
          classList: {
            contains: () => splatCurrent,
          },
        },
        resetCountdownCard: card,
      },
      motionPreferenceEnabled: () => true,
      resetExhaustedArmAnimationFrame: null,
      resetExhaustedPreviewRepeatTimer: null,
      resetExhaustedSplatLaunchTimer: null,
      resetExhaustedSplatRepeatTimer: null,
      resetExhaustedSequenceStartTimer: null,
    },
  );

  return { app, armPath, timerController };
}

describe("exhausted man developer preview", () => {
  it("keeps the dev preview arm sequence alive through non-Splat pace renders", () => {
    const { app, armPath, timerController } = createHarness();

    app.renderResetExhaustedPreview();
    const sequenceTimer = app.resetExhaustedSequenceStartTimer;
    const repeatTimer = app.resetExhaustedPreviewRepeatTimer;
    app.handlePaceStateChanged({
      previousState: { key: "on" },
      state: { key: "on" },
    });

    expect(timerController.activeTimer(sequenceTimer)).toBe(true);
    expect(app.resetExhaustedPreviewRepeatTimer).toBe(repeatTimer);

    timerController.runTimer(sequenceTimer);
    timerController.runFrame(app.resetExhaustedArmAnimationFrame);

    const restPath = "M 286 132 L 241 195 L 206.8 214.8";
    const raisedPath = "M 286 132 L 238.3 134.7 L 187.9 112.2";
    expect(armPath.attributes).toEqual([["d", restPath]]);
    expect(app.resetExhaustedArmAnimationFrame).toBeNull();

    timerController.runTimer(app.resetExhaustedSequenceStartTimer);
    timerController.runFrame(app.resetExhaustedArmAnimationFrame, 5000);
    expect(armPath.attributes.at(-1)[1]).not.toBe(restPath);
    timerController.runFrame(app.resetExhaustedArmAnimationFrame, 6200);
    expect(armPath.attributes.at(-1)).toEqual(["d", raisedPath]);
    expect(app.resetExhaustedArmAnimationFrame).toBeNull();

    timerController.runTimer(app.resetExhaustedSequenceStartTimer);
    timerController.runFrame(app.resetExhaustedArmAnimationFrame, 10_000);
    expect(armPath.attributes.at(-1)).toEqual(["d", restPath]);
    expect(app.resetExhaustedArmAnimationFrame).toBeNull();
    expect(app.resetExhaustedSequenceStartTimer).toBeNull();
  });

  it("cancels the pending arm wake when the preview is hidden", () => {
    const { app, armPath, timerController } = createHarness();
    app.renderResetExhaustedPreview();
    timerController.runTimer(app.resetExhaustedSequenceStartTimer);
    timerController.runFrame(app.resetExhaustedArmAnimationFrame);
    const hold = app.resetExhaustedSequenceStartTimer;
    expect(timerController.activeTimer(hold)).toBe(true);
    app.hideResetExhaustedPreview();
    expect(timerController.activeTimer(hold)).toBe(false);
    expect(app.resetExhaustedArmAnimationFrame).toBeNull();
    expect(armPath.attributes).toHaveLength(1);
  });

  it("restarts the full dev preview sequence on the bounded repeat timer", () => {
    const { app, timerController } = createHarness();

    app.renderResetExhaustedPreview();
    const initialFigure = app.resetExhaustedFigure;
    const firstRepeatTimer = app.resetExhaustedPreviewRepeatTimer;

    timerController.runTimer(firstRepeatTimer);

    expect(app.resetExhaustedFigure).not.toBe(initialFigure);
    expect(app.resetExhaustedSequenceStartTimer).not.toBeNull();
    expect(app.resetExhaustedPreviewRepeatTimer).not.toBeNull();
    expect(app.resetExhaustedPreviewRepeatTimer).not.toBe(firstRepeatTimer);
  });

  it("leaves repeat ownership with the Splat sequence while Splat is current", () => {
    const { app, timerController } = createHarness({ splatCurrent: true });

    app.renderResetExhaustedPreview();

    expect(app.resetExhaustedPreviewRepeatTimer).toBeNull();
    expect(timerController.activeTimerCount()).toBe(1);
  });
});
