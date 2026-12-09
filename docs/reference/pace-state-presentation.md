# Pace State Presentation

## Reading pace

The raw pace ratio divides the percentage of usage remaining by the percentage
of time remaining. A ratio of 1 means those shares match. A higher ratio means a
greater share of usage is left than time.

The dashboard and toolbar badge share one state model. Regular pace levels use
the same two-decimal ratio shown on the dashboard. At a shared legend endpoint,
the level closer to **Keep pace** applies. Special states compare the
displayed whole percentages. Bars and calculations can use bounded fractional
values. [Presentation model](../../collector/extension/pace-presentation.js) ·
[Ratio logic](../../collector/extension/pace-logic.js)

## Special states and reset timing

| State        | Live condition                                                                                                  |
| ------------ | --------------------------------------------------------------------------------------------------------------- |
| Big Bang     | Usage and time remaining both display `100%`.                                                                   |
| Perfect Sync | Usage and time remaining display the same percentage between `1%` and `99%`.                                    |
| Perfect Zero | Both display `0%`, with no earlier same-window `0%` usage reading while time showed a positive percentage.      |
| Singularity  | Perfect Zero applies and less than one minute remains before reset.                                             |
| Splat        | Usage displays `0%`, and either time displays a positive percentage or same-window history blocks Perfect Zero. |

Time remaining rounds to `0%` with fewer than 90 seconds left in a five-hour
window or 50 minutes 24 seconds in a weekly window. The countdown floors whole
minutes and displays zero with fewer than 60 seconds left. A first exhausted
reading in that final minute can enter Singularity directly. Earlier exhaustion
stays in Splat through the final bands. See the
[window history check](../../collector/extension/pace-window-history.js).

A held Splat, Perfect Zero, or Singularity shows `0.00` in both the featured
card and the comparison after expiry while its window key and reset identity
match. A new window releases the hold. An expired window without a matching
hold shows Nothingness in the featured card and `--` in the comparison.
[Hold logic](../../collector/extension/held-zero-state.js)

The ordinary countdown displays **Window ended** at reset. Live and held
Singularity display `0d 0h 0m` for both the reset and burnout countdowns. Big
Bang uses a model ratio of `1.00`, which the featured dashboard card displays as
`100%`.
[Dashboard summary](../../collector/extension/dashboard-pace-summary-methods.js)

## Badge and chart

The card, badge, and chart use distinct caps. A **Brake hard!** window
temporarily takes over the badge with its window label and shows the pace ratio
in the tooltip. Among critical windows, the lower ratio wins and ties prefer the
selected badge window. The preferred window resumes after the alert clears.
[Badge rules](../../collector/extension/background-logic.js)

The chart keeps historical readings at their collection times and updates the
current endpoint as the dashboard refreshes. The readout uses the underlying
ratio and marks points whose plotted value is capped. Synthetic crossing and
preview points show pace alone.

## Motion and previews

The rail is passive. Ordinary same-state refreshes preserve the active effect.
Changes between regular levels and Perfect Sync use the shared card fade and
pulse.

Above a pace of 7, the **Sprint faster!** scooter bounces faster and trails
exhaust farther behind. Speed bumps come more often and send the scooter higher.
These effects reach their maximum at the dashboard’s `100+` reading.

With motion enabled, Big Bang and Singularity start on state entry. An entry
while the tab is hidden waits until the dashboard is visible and the state has
been rechecked. Once a run starts, ordinary pace changes update the dashboard
underneath so the reveal shows the latest state. If Big Bang begins during
Singularity, its animation waits until Singularity finishes and plays once if
Big Bang is still current on the visible dashboard with motion enabled.
Hiding the tab or disabling
motion ends the run. Returning to the tab presents the current state through a
normal dashboard render.

Unpacked Dev Controls exercise state and timing variants using synthetic inputs.
The live readings and matching reset identities still govern held states.
[Preview inputs](../../collector/extension/preview-control.js)

See [Big Bang](big-bang-transition.md),
[Singularity](singularity-transition.md), and the
[Push harder fish tank](push-harder-fish-tank.md) for effect-specific
constraints, and the [custom icon guide](../guides/custom-icons.md) for artwork
ownership.
