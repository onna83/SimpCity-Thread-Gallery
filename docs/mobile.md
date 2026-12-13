# Mobile edition

The installable file is [SimpCity-Thread-Gallery-Mobile.user.js](../SimpCity-Thread-Gallery-Mobile.user.js), version **1.0.0**. It targets the Galaxy S23 FE in Edge on Android and has its own settings and storage. The Timeline desktop file keeps its existing behavior.

## Installation

1. Open Tampermonkey in Edge. If needed, use the [official Tampermonkey site](https://www.tampermonkey.net/) to find its Microsoft Edge extension.
2. Create a new userscript, replace its contents with the entire Mobile `.user.js` file, and save.
3. Enable **SimpCity Thread Gallery Mobile**. Disable the Timeline/stable thread gallery scripts on the phone, since those versions also match the same thread pages and install their own keyboard handlers and scroll locks.
4. Reload a thread and tap **Open Mobile**.

No build step or additional script is needed on the phone. Mobile settings, download history, thread selections, scan progress, and cached indexes are independent from Timeline. There is no automatic transfer of desktop settings; importing a Timeline settings backup explicitly can replace the mobile defaults.

## Browsing

- **Sources** opens the current-page, selected-page, page-range, new-pages, and whole-thread scan controls. A running thread scan can be canceled there.
- **Filters** contains sorting, reply grouping, resolution/download filters, author/host filters, layout, media size, and one/two grid columns.
- **Select** opens bulk selection. Individual cards have a visible touch checkbox. The selection and download dock grows within the layout so it does not cover the last cards.
- **Settings** contains appearance, downloads, blocked URL fragments, backup/import, and diagnostics. The top **More** menu keeps quick appearance and media-list export actions.
- The page picker and previous/next buttons in the dock move between result pages. The default is 40 cards per view; virtualized Masonry remains available through Filters.

## Image viewer

- Tap an image to open it.
- Double-tap to show the loaded image at its natural dimensions; double-tap again to fit. Images already at their natural size stay at that size.
- Pinch to zoom and drag to pan. A horizontal swipe moves to the previous/next image while fitted.
- The toolbar provides zoom, fit, download, details, fullscreen, and close controls. Details start closed and have their own close button.
- The thumbnail strip and previous/next buttons also work for supported videos. Native video controls handle playback.

If a host supplies only a preview, natural-size zoom uses that loaded preview's dimensions. It cannot recover detail that the host did not provide. The existing viewer labels previews and retains the Open source link.

The layout accounts for the browser's visible viewport, the phone keyboard, portrait/landscape changes, and safe-area insets. Search is not automatically focused when opening. The thread page's original viewport configuration is restored when closing the gallery.

## Defaults and verification

Mobile starts with a two-column uniform grid, 40 items per view, one simultaneous download, and 100 MB ZIP parts. Other Timeline capabilities, including the Posts tab when grouping by reply, remain available. Large scans and ZIP creation still use browser memory.

Automated checks run the actual mobile userscript in Edge against a local synthetic thread at 320 × 740, 360 × 780, 384 × 832, 412 × 915, and 832 × 384. They cover layout bounds, touch targets, paging, selection, source/filter sheets, settings, themes, lightbox zoom, viewport restoration, and reopening. Additional injected touch input exercises menus, double taps, pinching, panning, swiping, and rotation. This is browser emulation; physical S23 FE hardware and the Android Tampermonkey runtime have not been tested.

See the [gallery preview](mobile-preview.png) and [viewer preview](mobile-viewer.png). Both use abstract synthetic images served locally.

## Development

The mobile file is generated to keep scanning, media resolvers, download validation, and future core fixes shared with Timeline. Edit these sources:

- `mobile/ui.css`: phone layout and visual scaling.
- `mobile/ui.js`: bottom sheets, navigation, viewport lifecycle, and mobile controls.
- `mobile/viewer.js`: touch/mouse image gestures.
- `scripts/build-mobile.cjs`: mobile version, identity, defaults, and core integration points.

Rebuild and validate from the repository directory:

```powershell
node scripts/build-mobile.cjs
node --check SimpCity-Thread-Gallery-Mobile.user.js
node scripts/build-mobile.cjs --check
node --test tests/core.test.cjs tests/boot.test.cjs tests/mobile.test.cjs
```

The builder checks its source markers and fails when the Timeline structure changes unexpectedly. The tests also check that the generated installable file exactly matches its sources. Browser tests detect Edge/Chrome on Windows or Chromium on Linux; `MOBILE_TEST_BROWSER` can select a different Chromium executable.
