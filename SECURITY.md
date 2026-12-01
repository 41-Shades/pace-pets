# Security

Report issues in the Manifest V3 extension, packaged assets, validation tooling,
or public security and privacy claims. The [manifest](collector/extension/manifest.json)
defines permissions, and [Privacy](PRIVACY.md) defines the data boundary for both
Store and unpacked installs.

## Sensitive Data Boundaries

Do not include cookies, auth headers, access tokens, raw upstream responses,
raw HTML, raw page text, screenshots, account identifiers, or real usage
history in reports.

If a security issue appears to require sensitive evidence, first request a
private maintainer channel from the place where you received the extension.

## Dependency And Upstream Notes

Chart.js is pinned in [package.json](package.json) and bundled with the extension.
See the [Testing Guide](docs/guides/testing.md#dependency-audit-exception) for the
development dependency audit exception.
