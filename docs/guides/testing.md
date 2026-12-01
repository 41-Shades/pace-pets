# Testing Guide

Choose the check that covers the change. Use `npm run test -- <test-file>` for
deterministic runtime behavior in Node and `npm run smoke` for extension wiring
and sample-data checks. Use `npm run lint:extension` for bundle contracts such as
Manifest V3 permissions, CSP, and local resource loading, and
`npm run lint:assets` for vendored files and icon assets. The
[scripts in package.json](../../package.json) define the check groups.

CI runs `npm run check` and `npm run security:check`. Use
[`./scripts/chks`](../../scripts/chks) for the full local release gate. See
[Release Packaging](../operations/release-packaging.md) for when release checks
can be reused.

Keep the default suite in Node. Add targeted browser verification when a bug or
behavior depends on the browser. Use small synthetic fixtures and follow
[Security](../../SECURITY.md) when collecting or sharing evidence.

## Dependency Audit Exception

Both production and full audits retain the high/critical failure threshold. The
production audit has no exceptions. Audit errors and invalid reports fail the check.

On 2026-10-22, the project accepted
[GHSA-vfj7-8cjw-p6xm](https://github.com/advisories/GHSA-vfj7-8cjw-p6xm)
(CVE-2026-93687) for development-only `braces@3.0.3` and findings caused solely
by that advisory in the Stylelint dependency chain. It requires deeply nested
attacker-controlled glob patterns. Pace Pets passes repository-controlled
patterns and ships none of the affected packages. No patched release was
available when the exception was accepted.

The allowed versions and dependency chain live in
[`scripts/dependency-audit.mjs`](../../scripts/dependency-audit.mjs). Reassess
the exception during dependency reviews and before accepting external glob
patterns or changing production scope. Remove it when a fix or advisory
correction makes it unnecessary.
