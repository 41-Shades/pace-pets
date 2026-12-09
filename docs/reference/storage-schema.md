# Storage Schema

Use this reference when checking what a local profile stores. [Privacy](../../PRIVACY.md)
defines the public data boundary. [Sample usage](../../data/usage.sample.json)
provides synthetic window values. The linked normalizers own validation and defaults.

## Stored Fields

- `codexUsageHistory` holds `historyVersion` and `samples`. A sample contains
  `id`, `collectedAt`, `source`, `collectorVersion`, and `windows`. Each supported
  window has `remainingPercent`, `usedPercent`, `resetsAt`, and `windowMinutes`.
  A corrected relative deadline also carries its original timestamp in `resetIdentityAt`.
  New sample IDs come from collection time. [History store](../../collector/extension/history-store.js)
- `pacePetsManualRefreshCooldownUntil` holds an ISO deadline so a service worker
  restart preserves the shared cooldown for automatic and manual usage checks. Expired, invalid, and
  farther-future deadlines outside the cooldown window are ignored. [Refresh control](../../collector/extension/refresh-control.js)

## Refresh Status

`codexUsageRefreshStatus` records the latest check independently of the chart
history. A successful check stores its status and any changed history together.
An unchanged plateau advances the checked time without rewriting history.
The status holds `ok`, `message`, `authFailure`, `statusCode`, `refreshedAt`,
`badgeWindowKey`, `badgePaceRatio`, `heldZeroStates`, `sampleCount`, and
`stored`. An unavailable badge ratio is `null`. Failure messages are redacted. A failed check preserves safe terminal
state holds, each keyed by usage window and containing only a `stateKey` and its
`resetsAt` identity. [Refresh status](../../collector/extension/refresh-status.js) ·
[Held states](../../collector/extension/held-zero-state.js)

## Local Preferences

| Storage                | Key                                               | Purpose                                                                                                                                                                                                   |
| ---------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `chrome.storage.local` | `codex-usage-window`                              | Toolbar badge window shared with its context menu. [Window contract](../../collector/extension/usage-windows.js)                                                                                          |
| `chrome.storage.local` | `pace-pets-dashboard-audio`                       | Enabled and volume values shared across dashboard pages. Playback readiness remains page-local and can require a Chrome user gesture. [Audio preferences](../../collector/extension/audio-preferences.js) |
| `chrome.storage.local` | `pacePetsDeveloperOptions`                        | Display-only overrides from unpacked developer controls. [Developer options](../../collector/extension/developer-options.js)                                                                              |
| `sessionStorage`       | `pace-pets-dashboard-window`                      | Dashboard selection, seeded from the badge preference and then independent for each tab.                                                                                                                  |
| `localStorage`         | `codex-usage-theme`, `pace-pets-dashboard-motion` | Extension-page theme and motion preferences. Motion changes propagate across open dashboards.                                                                                                             |

The [dashboard preferences module](../../collector/extension/dashboard-preferences.js)
owns the dashboard-local keys. Badge and dashboard selections resolve against
the latest successful sample. If the selected window disappears, the remaining
window replaces it. A returning window becomes available without being selected
automatically. Weekly is the default before the first sample.

## Normalization Rules

History normalization drops unsupported windows and invalid or future samples,
deduplicates by sample ID, sorts by collection time, and caps both retention and
sample count. It compacts unchanged plateaus and persists read-time repairs when
needed.

Each quota window needs a valid reset time. An absolute reset takes precedence.
A relative offset rounds to a minute boundary, up for a positive offset and down
otherwise. Consecutive estimates within one minute of the original deadline
keep that deadline while it agrees with the reported active or expired state.
A correction retains the window identity. Charts and held states match by
window key and identity, using `resetsAt` when `resetIdentityAt` is absent.
Chart history includes matching readings collected less than one minute before
the inferred start.
[History store](../../collector/extension/history-store.js) ·
[Usage normalization](../../collector/extension/usage.js)

**Clear data** removes history and refresh status. See
[Extension Architecture](extension-architecture.md) for how the worker prevents
an older request from repopulating them and how dashboard loads recover.
