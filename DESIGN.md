# Design: fiesta.

**Idea:** the song as a poster. The album cover that's playing sets a single hue, and the whole interface is built from it.

- **Colour:**
  - Two variables, `--h` (hue) and `--k` (intensity), are taken from the cover in OKLCH (`web/src/lib/song-color.ts`).
  - Lightness is fixed, so contrast holds with any cover.
  - With no music, `--h` starts at a random hue and turns as the mouse moves, 5 degrees per 100 px. It carries over between pages.
  - Red, green and amber are only for states.
- **Type:** Bricolage Grotesque, bundled with the app. Narrow and heavy (`poster`) for titles and numbers; regular for reading.
- **Shapes:**
  - a pill for anything you tap; text fields and the cards you choose from use 16 px corners;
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
- **Controls (`web/src/controls.css`):**
  - What you choose is marked by one shape that travels whole to its new place in 200 ms, without stretching. No option may sit above that shape, not even with focus: its text would be light on light. Text changes colour exactly where the edge passes. Use `useGlide` or `Tabs` (`components/glide.tsx`), never two separate backgrounds.
  - On the party type cards the colour dissolves into a shadow while it crosses, and that shadow never takes more room than one card. The tick is drawn on arrival and never slides.
  - A vote or a like fills the button from below and its number rolls (`Roll`).
  - Checkboxes, sliders and dropdowns use a soft spring. Buttons, text fields and folds are quieter: 200 ms at most and no bounce.
  - A button that changes its text keeps its width (`Swap`), and copying confirms on the button itself (`CopyButton`).
- **Motion:** only for entrances, changes of position, your song and the control you are touching. With the keyboard, menus, options, buttons, fields and folds change at once. Turning the resting colour may only stop colour transitions, never movement: give the control the `moves` class and time its colours with `--tint`. It respects "reduce motion": everything ends in the same place without moving.

UI rules applied: 4.5:1 contrast, visible focus, 44 px targets, an alternative to dragging, no emoji as icons.
