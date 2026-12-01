import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "..",
);

async function importExtensionScript(source) {
  await import(pathToFileURL(path.join(projectRoot, source)));
}

function fakeContext() {
  return {
    fillRect: vi.fn(),
    setTransform: vi.fn(),
  };
}

function fakeCanvas(context) {
  return {
    className: "",
    height: 0,
    parent: null,
    style: {},
    width: 0,

    getContext: vi.fn((type) => (type === "2d" ? context : null)),
    remove() {
      if (!this.parent) {
        return;
      }

      this.parent.children = this.parent.children.filter(
        (child) => child !== this,
      );
      this.parent = null;
    },
    setAttribute: vi.fn(),
  };
}

function fakeBody() {
  return {
    children: [],

    append(...nodes) {
      for (const node of nodes) {
        node.parent = this;
        this.children.push(node);
      }
    },
  };
}

beforeAll(async () => {
  globalThis.PacePetsDashboardBigBangSceneDraw = {
    STATIC_AT_MS: 6820,
    drawFrame: vi.fn(),
    unit: (value) => Math.min(Math.max(value, 0), 1),
  };
  globalThis.PacePetsDashboardBigBangSceneFactory = {
    createSceneState: vi.fn((width, height) => ({ height, width })),
  };
  globalThis.PacePetsDashboardBigBangWebglRenderer = {
    END_MS: 10870,
    create: vi.fn(),
  };

  await importExtensionScript(
    "collector/extension/dashboard-big-bang-scene.js",
  );
  await importExtensionScript(
    "collector/extension/dashboard-big-bang-transition-renderer.js",
  );
});

beforeEach(() => {
  vi.clearAllMocks();
  const context = fakeContext();
  const body = fakeBody();
  globalThis.document = {
    body,
    createElement: vi.fn(() => fakeCanvas(context)),
  };
  globalThis.innerHeight = 600;
  globalThis.innerWidth = 800;
  globalThis.devicePixelRatio = 2;
  globalThis.addEventListener = vi.fn();
  globalThis.removeEventListener = vi.fn();
  globalThis.requestAnimationFrame = vi.fn(() => 1);
  globalThis.cancelAnimationFrame = vi.fn();
  globalThis.setTimeout = vi.fn(() => 1);
  globalThis.clearTimeout = vi.fn();
});

function mountedRenderer() {
  const renderer = {
    destroy: vi.fn(),
    mount: vi.fn(() => true),
    render: vi.fn(),
  };
  globalThis.PacePetsDashboardBigBangWebglRenderer.create.mockReturnValue(
    renderer,
  );
  return renderer;
}

describe("PacePetsDashboardBigBangScene", () => {
  it("aborts instead of running a partial transition when WebGL cannot mount", async () => {
    const renderer = {
      destroy: vi.fn(),
      mount: vi.fn(() => false),
      render: vi.fn(),
    };
    globalThis.PacePetsDashboardBigBangWebglRenderer.create.mockReturnValue(
      renderer,
    );
    const onSettled = vi.fn();
    const onSpaceBackgroundRevealStart = vi.fn();

    const scene = globalThis.PacePetsDashboardBigBangScene.create({
      onSettled,
      onSpaceBackgroundRevealStart,
    });

    await expect(scene.play()).resolves.toBe(false);

    expect(renderer.mount).toHaveBeenCalledOnce();
    expect(renderer.destroy).toHaveBeenCalledOnce();
    expect(globalThis.requestAnimationFrame).not.toHaveBeenCalled();
    expect(globalThis.document.body.children).toEqual([]);
    expect(onSettled).not.toHaveBeenCalled();
    expect(onSpaceBackgroundRevealStart).not.toHaveBeenCalled();
  });

  it("draws the pre-bang hold once and redraws it only after resize", () => {
    mountedRenderer();
    const scene = globalThis.PacePetsDashboardBigBangScene.create();

    scene.play();
    const context = globalThis.document.body.children[0].getContext("2d");
    scene.render(0);

    expect(context.fillRect).toHaveBeenCalledTimes(1);
    expect(globalThis.requestAnimationFrame).toHaveBeenCalledOnce();
    expect(globalThis.setTimeout).toHaveBeenCalledWith(
      expect.any(Function),
      2000,
    );

    globalThis.innerWidth = 900;
    scene.handleResize();

    expect(context.fillRect).toHaveBeenCalledTimes(2);
    expect(context.fillRect).toHaveBeenLastCalledWith(0, 0, 900, 600);

    const resumeAfterHold = globalThis.setTimeout.mock.calls[0][0];
    resumeAfterHold();

    expect(globalThis.requestAnimationFrame).toHaveBeenCalledTimes(2);
    expect(globalThis.removeEventListener).toHaveBeenCalledWith(
      "resize",
      scene.handleResize,
    );
  });

  it("stops hidden 2D drawing at exact zero opacity while WebGL continues", () => {
    const renderer = mountedRenderer();
    const scene = globalThis.PacePetsDashboardBigBangScene.create();

    scene.play();
    const canvas = globalThis.document.body.children[0];
    scene.render(0);
    scene.render(9599);

    expect(
      globalThis.PacePetsDashboardBigBangSceneDraw.drawFrame,
    ).toHaveBeenCalledOnce();
    expect(renderer.render).toHaveBeenCalledOnce();

    scene.render(9600);
    scene.render(9601);

    expect(
      globalThis.PacePetsDashboardBigBangSceneDraw.drawFrame,
    ).toHaveBeenCalledOnce();
    expect(renderer.render).toHaveBeenCalledTimes(3);
    expect(globalThis.document.body.children).not.toContain(canvas);
  });
});

describe("Big Bang canvas lifetimes", () => {
  it("retains the final visible cover and invalidates it on DPR changes", () => {
    mountedRenderer();
    const scene = globalThis.PacePetsDashboardBigBangScene.create();
    const draw = globalThis.PacePetsDashboardBigBangSceneDraw.drawFrame;
    scene.play();
    scene.render(0);
    scene.render(8820);
    scene.render(8837);
    expect(draw).toHaveBeenCalledOnce();
    globalThis.devicePixelRatio = 1.25;
    scene.render(8854);
    expect(draw).toHaveBeenCalledTimes(2);
    scene.stop();
  });

  it.each([true, false])(
    "releases transparent canvases and respects cancellation (%s)",
    async (cancel) => {
      const renderer = mountedRenderer();
      const onSettled = vi.fn();
      const now = vi.spyOn(performance, "now");
      try {
        const scene = globalThis.PacePetsDashboardBigBangScene.create({
          onSettled,
        });
        const done = scene.play();
        scene.render(0);
        scene.render(12869);
        expect(renderer.render).toHaveBeenCalledOnce();
        now.mockReturnValue(12870);
        scene.render(12870);
        expect(document.body.children).toHaveLength(0);
        expect(renderer.destroy).toHaveBeenCalledOnce();
        expect(onSettled).not.toHaveBeenCalled();
        expect(setTimeout.mock.lastCall[1]).toBe(1330);
        if (cancel) {
          scene.stop();
          expect(clearTimeout).toHaveBeenCalled();
          await expect(done).resolves.toBe(false);
          return;
        }
        now.mockReturnValue(14200);
        setTimeout.mock.lastCall[0]();
        expect(onSettled).toHaveBeenCalledOnce();
        expect(setTimeout.mock.lastCall[1]).toBe(5200);
        now.mockReturnValue(19400);
        setTimeout.mock.lastCall[0]();
        await expect(done).resolves.toBe(true);
      } finally {
        now.mockRestore();
      }
    },
  );
});

describe("Big Bang dashboard visibility", () => {
  it.each([true, false])(
    "uncovers the icon on reveal or interruption (%s)",
    async (interrupt) => {
      mountedRenderer();
      const classes = new Set();
      document.body.classList = {
        add: (...names) => names.forEach((name) => classes.add(name)),
        contains: (name) => classes.has(name),
        remove: (...names) => names.forEach((name) => classes.delete(name)),
      };
      const hidden = () => classes.has("is-big-bang-chrome-hidden");
      const cover = vi.fn(hidden);
      const background = vi.fn(hidden);
      const visible = vi.fn(hidden);
      const transition =
        globalThis.PacePetsDashboardBigBangTransitionRenderer.create({
          onCanvasCoverStart: cover,
          onCanvasCoverEnd: background,
          onDashboardVisible: visible,
        });
      const done = transition.play();
      expect(cover.mock.results[0].value).toBe(true);
      transition.scene.render(0);
      transition.scene.render(4600);
      expect(background.mock.results[0].value).toBe(true);
      expect(visible).not.toHaveBeenCalled();
      if (interrupt) {
        transition.stop();
      } else {
        transition.scene.render(14200);
        expect(visible.mock.results[0].value).toBe(false);
        transition.scene.render(19400);
      }
      await expect(done).resolves.toBe(!interrupt);
      expect(visible).toHaveBeenCalledOnce();
      expect(visible.mock.results[0].value).toBe(false);
      expect(classes.size).toBe(0);
    },
  );
});
