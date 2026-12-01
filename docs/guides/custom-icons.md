# Custom Icons

## Replace Existing Files

For an unpacked install, replace PNGs in [the default theme](../../collector/extension/themes/default/) using the existing filenames.

- Match the app icon dimensions of 16, 32, 48, and 128 pixels square. Keep the mascot readable at 16 pixels.
- Keep transparent backgrounds on pace icons and effect artwork.

Reload the extension from `chrome://extensions` after replacing files.

To regenerate the default app icons, run `npm run icons:app` using the [mascot source image](../../scripts/assets/app-icon-mascot-source.png).

The [Exhausted man PNG](../../collector/extension/themes/default/effects/reset-exhausted/exhausted-person.png) supplies the pose, scale, and face for the [live SVG trace](../../collector/extension/dashboard-reset-exhausted-figure.js).

## Rename Files

Update paths in the [theme asset manifest](../../collector/extension/themes/default/asset-manifest.js). For app icons, update both `icons` and `action.default_icon` in the [Chrome extension manifest](../../collector/extension/manifest.json). Keep the standard app icon filenames if you use the generator.
