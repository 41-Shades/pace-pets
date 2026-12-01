# Pace Pets

Pace Pets is an unofficial, local-only Chrome extension for viewing Codex usage, pace, and reset timing.

## Install / Update

- **Chrome Web Store.** Install [Pace Pets](https://chromewebstore.google.com/detail/pace-pets/dgemeohjkjclceamjacmfneodafbcbdk). Chrome handles updates.
- **Unpacked source.** In `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select `collector/extension` from this repository. Reload the extension after updating the source.

Sign in to ChatGPT in the same Chrome profile. Click the Pace Pets toolbar icon to open the dashboard, then use its refresh control to grant ChatGPT site access and run the first usage check. Right-click the toolbar icon to choose an available badge view.

## Data & Privacy

Usage history stays in your Chrome profile. See [Privacy](PRIVACY.md) for what Pace Pets reads and stores and [Security](SECURITY.md) for reporting guidance.

## Development

After updating the pinned `chart.js` dependency, run `npm run vendor:chart` to refresh the extension's browser bundle. See the [Testing Guide](docs/guides/testing.md) for development checks.

## Maintenance

Pace Pets is maintained on a best-effort basis. The maintainer reviews issues and pull requests at their discretion.

## License

MIT. See [LICENSE](LICENSE).

## Project Docs

- [Custom Icons](docs/guides/custom-icons.md)
- [User Experience Map](docs/reference/user-experience-map.md)
- [Extension Architecture](docs/reference/extension-architecture.md)
- [Pace State Presentation](docs/reference/pace-state-presentation.md)
- [Singularity Transition](docs/reference/singularity-transition.md)
- [Storage Schema](docs/reference/storage-schema.md)
- [Chrome Web Store Listing Copy](docs/operations/chrome-web-store-listing.md)
- [Release Packaging](docs/operations/release-packaging.md)
