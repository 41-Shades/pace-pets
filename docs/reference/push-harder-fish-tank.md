# Push Harder Fish Tank

Keep the status card readable as the pool fills. Introduce a few swimmers and
bottom accents in stages based on pool fill. Sweat pulse intensity controls the
drops, and the current water level gives them their landing surface. Keep
swimmer variation at offscreen re-entry and leave bottom decor mostly stable.

The water renderer clips submerged contents to the pool. Draw the whale outside
that clip so its spout can cross the surface, then redraw the wave line.
[Water renderer](../../collector/extension/dashboard-push-water-renderer.js)

When adding an ocean icon, map its PNG in the theme manifest. Choose a slot and
set its facing, movement, and water band in the tank data. Adjust floor sink for
bottom art as needed. Use zero facing for front-facing art such as the crab,
and fix any visible matte in the PNG.
[Theme asset manifest](../../collector/extension/themes/default/asset-manifest.js) ·
[Tank metadata and fill thresholds](../../collector/extension/dashboard-push-tank-data.js)

In the unpacked Dev Controls, select **Push harder** and toggle **Max pool
fill** to preview the later stages. Use **Rare burst (5%)** to check how the
sweat lands at the waterline.
