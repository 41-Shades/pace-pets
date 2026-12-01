# Extension Architecture

## Runtime Boundaries

The Manifest V3 service worker owns usage collection and the toolbar badge.
The dashboard renders from extension-local history and status. Its clock-driven
updates reuse cached state without messaging the worker. See
[Privacy](../../PRIVACY.md) and the [Storage Schema](storage-schema.md) for
the network and persistence boundaries.

The worker, dashboard, and unpacked preview page load their scripts in the
order defined by the [runtime manifest](../../collector/extension/runtime-manifest.js).
The [dependency checks](../../scripts/runtime-dependency-contract.mjs) verify
that order separately from the shipped runtime.

## Usage Collection

Automatic and manual usage checks share a persisted deadline of one minute
from the start of the last check. After a reading, the worker schedules the next
usage alarm for the normal five-minute interval or the earliest approaching
transition in either window. An early alarm is rescheduled for the deadline.
The separate badge alarm uses cached usage and preserves a stored refresh failure.
[Refresh schedule](../../collector/extension/refresh-schedule.js)

One request deadline covers the session probes, usage fetch, retry, and
response parsing so the worker can record a timeout. Probe and parse failures
use stable messages to keep response contents out of logs and stored status.
The provider adapter identifies recognized account quotas by declared duration,
regardless of their upstream labels. Separate metered-feature buckets stay
outside the supported account windows.
[Usage source](../../collector/extension/background-usage-source.js)

## State and Playback Ordering

History writes, read-time repairs, refresh status, and clearing share a
cross-context Web Lock. When the worker handles **Clear data**, it invalidates
older refresh work before it takes the lock. A pending permission check,
cooldown check, or fetch cannot restore cleared history or status.
[Refresh runner](../../collector/extension/background-refresh-runner.js)

Only the latest dashboard load can commit. A status-only update can reuse
cached history while idle and starts a newer load when a read is pending.
During clear, cached renders cannot release pending transitions. Success
renders the committed clear result first. Other open dashboards discard cached
terminal states when Chrome announces the history removal. A failed clear
shows an inline error beside **Clear data**, allows retry, and rereads local state.
If that read fails, the prior view is authoritative again only if it was
authoritative before clear and no newer read is pending.
[Dashboard state methods](../../collector/extension/dashboard-state-methods.js)

Special transitions check dashboard authority and audio preparation separately.
Ordinary rendering proceeds during audio startup, and the browser resume
attempt has a time limit. A transition triggered by the first authoritative
render or queued while waiting for audio uses the settled startup outcome. If
audio is unavailable, that visual plays once silently. A later transition
that waited only for dashboard state uses live page audio. See
[Pace State Presentation](pace-state-presentation.md) for effect behavior.

## Unpacked Previews

Open `chrome-extension://<extension-id>/dev-flags.html` in an unpacked install
for display overrides and one-shot previews. The Store package omits the
controls page. One-shot previews leave stored options alone. For previews
that require a response, the worker dispatches to one dashboard at a time and
tries another after a delivery failure or a retryable result. A timeout or
disconnect after dispatch ends the request because the effect may already have
played. [Preview broker](../../collector/extension/background-dev-preview-broker.js)
