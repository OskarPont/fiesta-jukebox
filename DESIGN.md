# Design: fiesta.

**Idea:** the song as a poster. The album cover that's playing sets a single hue, and the whole interface is built from it.

- **Colour:**
  - Two variables, `--h` (hue) and `--k` (intensity), are taken from the cover in OKLCH (`web/src/lib/song-color.ts`).
  - Lightness is fixed, so contrast holds with any cover.
  - With no music, `--h` starts at a random hue and turns as the mouse moves, 5 degrees per 100 px. It carries over between pages.
  - Red, green and amber are only for states.
- **Type:** Bricolage Grotesque, bundled with the app. Narrow and heavy (`poster`) for titles and numbers; regular for reading.
- **Shapes:**
  - a pill for anything you tap;
  - 24 px corners on panels;
  - 8 to 16 px corners on covers;
  - no decorative shadows or gradients.
- **Guest:**
  - "Add a song" stays under your thumb, and search takes the whole screen.
  - Targets are 44 px or larger.
- **TV:** everything is sized in `--u`, which works in landscape and portrait.
- **TV browser (`web/public/tv/`):**
  - the same look, written by hand for browsers from about 2019 and copied to `dist` without compiling;
  - ES5 and no `oklch`, `clamp`, `gap` in flex, `aspect-ratio`, `inset` or `:is`; `test/unit/tv.test.mjs` fails if one slips in;
  - sized in `rem` against the viewport, with colours computed to hex in `tv.js`;
  - nothing covers the queue, the QR code or the party name.
- **Host panel:**
  - three views: Live, The night and Party settings;
  - Ctrl K for any action;
  - anything that can be undone is undone from a toast; anything that can't is confirmed first.
- **Motion:** only for entrances, changes of position and your song. It respects "reduce motion".

UI rules applied: 4.5:1 contrast, visible focus, 44 px targets, an alternative to dragging, no emoji as icons.
