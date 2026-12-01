# Big Bang Transition

Big Bang should read as cosmic first light. Use cool white, cyan, blue, and
violet for the dashboard and badge. Reserve amber for the ignition core.

Hold a fully dark frame before the seed appears. The 2D Canvas draws the
ignition and plumes, and WebGL handles the dense ray expansion. Start revealing
the shared space backdrop under the temporary canvases. Dashboard chrome
returns after the backdrop is established. Keep physical-pixel budgets explicit
and keep full-viewport blur out of the expansion. A WebGL mount failure ends the
sequence and restores the dashboard.
[Scene timing](../../collector/extension/dashboard-big-bang-scene.js) ·
[Opening draw](../../collector/extension/dashboard-big-bang-scene-draw.js)

The two packaged `the-great-beyond` excerpts share one Web Audio clock anchor.
The return excerpt intentionally fades out after the visual sequence ends. If
audio unlock is pending, that run stays silent.
[Audio timeline](../../collector/extension/dashboard-big-bang-audio-timeline.js) ·
[Packaged clip mapping](../../collector/extension/audio-clips.js)

In an unpacked build, keep the dashboard visible on **Big Bang** with motion
enabled. In Dev Controls, select **Video Capture** → **Replay Big Bang**. Check
the dark opening and backdrop handoff. Enable dashboard audio before replaying
to check the crossfade and return tail.
[Shared motion and preview rules](pace-state-presentation.md#motion-and-previews)
