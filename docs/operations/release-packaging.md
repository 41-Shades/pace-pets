# Release Packaging

Package from reviewed public source. For local development, load
`collector/extension/` as an unpacked extension. The approved Store copy and
public listing URL live in the [listing mirror](chrome-web-store-listing.md).

## Package Command

`npm run package:extension` writes three release artifacts to `dist/`.

- `pace-pets-chrome-extension-v<version>.zip`
- `pace-pets-chrome-extension-v<version>.release.json`
- `pace-pets-chrome-extension-v<version>.zip.sha256`

The packager validates the extension and vendored assets before writing the
ZIP. The runtime contracts supply the ZIP allowlist. The release check verifies
tracked source, version alignment, and ignore and export rules. See the
[packager](../../scripts/package-extension.mjs),
[allowlist](../../scripts/extension-check-required-files.mjs), and
[release check](../../scripts/release-artifact-check.mjs).

## Version Selection

Resolve the published Store version before preparing the release PR. Include
any required bump with the source changes and align `package.json`,
`package-lock.json`, and `collector/extension/manifest.json`. Bump only for
packaged behavior, asset, permission, or release content changes. Use a patch
for fixes, a minor version for visible feature bundles, and a major version for
substantial repositioning or incompatible behavior.

## GitHub Tags And Releases

1. Commit the reviewed public source, leave a clean working tree, and create a
   local `v<version>` tag on the exact release commit.
2. Run `./scripts/chks` unless passing source checks already cover the identical
   tree and runtime and dependency inputs. Record those inputs and rerun
   missing, failed, or invalidated gates. Always run `npm run lint:release` on
   the final tagged `HEAD`.
3. Run `npm run package:extension` exactly once from the clean local tag before
   pushing it. Verify the ZIP checksum against the sidecar and inspect the
   allowlisted contents. Require the release metadata to match the version,
   filename, SHA-256, commit, and exact tag, with `source.workingTreeClean` set
   to `true`.
4. Push the release commit and tag to GitHub. Create the matching GitHub
   Release from that tag, generate notes from the previous shipped tag, attach
   all three inspected artifacts, and mark the Release Latest. Verify the
   remote tag commit, Latest status, artifact names, sizes, and available
   digests. Record the Release URL and ZIP SHA-256.
5. Submit the same inspected ZIP to the Chrome Web Store or other distribution
   channel. After publication, confirm the published version matches the release
   and GitHub marks the newest shipped version Latest.

Reuse the inspected artifacts after pushing the tag. Stop and preserve the
evidence if the source, tag, or artifacts disagree. Resolve the mismatch before
starting another release attempt.
