# Interactive How to play guides

Every new game supplies a How to play guide with at least one playable example.
Aviarium owns the guide page, navigation, and layout. The game owns what it
teaches and how its practice board works.

## Design the lesson

1. State the goal and how a run finishes. Explain the core rule and give the
   player one concrete action to try. Add a separate example for a control or
   rule that needs hands-on practice.
2. Start from a small, fixed scenario where the intended action is available
   immediately. Pre-fill the parts of a board that are outside the lesson.
   If the lesson uses randomness, seed it so reset reproduces the same outcome.
3. Give immediate feedback that explains what happened and what to try next.
   Include **Reset example** for stateful practice. Reset the board, selected
   tools, feedback, score, and random sequence where applicable.
4. Match the real game's relevant rules, controls, and feedback. Reuse its rule
   functions, board components, or input helpers where they fit. Keep practice
   state inside the example component, isolated from saved games, leaderboard
   submissions, and Daily Challenge attempts.

## Register the guide

- Add structured guide sections to the game's
  [`cartridge.manifest.json`](cartridge-contract.md). Each section has
  a localized title, localized paragraphs and an optional demo id. Declare the
  demo ids in the manifest's `guide.demos`.
- Add game-owned example components alongside the game's browser adapter and
  export them through its demo map (for example `sudokuDemos`). The repository
  test checks that manifest demo references and adapter exports match exactly.
- Add game-owned English and Dutch guide copy to the package's locale resources.
  Use `{ source: 'game', key }` references in the manifest; platform standard
  labels stay in the platform messages. The platform merges game resources into
  its translation catalog.
- Aviarium renders the sections in order and exposes **How to play** from the
  game menu at `/games/<id>/how-to`. Reuse the
  [shared guide styles](../apps/web/src/game-guide.css) for example layout,
  buttons, and feedback. The game supplies its board-specific styling.
- The shared guide header shows the game's Library card art by default. A game
  can provide `wideArt` for a wider composition in the guide and any Featured
  slide. Keep the subject readable in the compact mobile crop.
- Guide demo components execute in the isolated demo runtime after the runtime
  migration. Until then they remain adapter components; they must not create
  attempts, saves, completions, leaderboard entries or Challenge claims.

## Match supported inputs and presentation modes

- Make the practice action reachable by keyboard and touch where the game
  supports them. Provide a keyboard equivalent for gestures such as holding,
  swiping, or dragging. Use descriptive control names, visible focus, and
  `aria-pressed` for toggle controls.
- Announce outcomes with `role="status"`. Use text, symbols, or borders so
  progress and errors remain understandable in reader mode. Respect reduced
  motion when the board shares animated components.
- Use the shared responsive layout. The guide can scroll vertically, with its
  examples and controls reachable on a narrow phone without horizontal
  scrolling. At wider widths, text and examples can sit side by side.

## Verification

Add browser coverage that opens **How to play** from the game menu and performs
the taught action. Check the visible outcome, reset, and return to the menu.
Exercise the inputs the lesson teaches, including a keyboard path and touch
where supported. Check narrow viewport fit, reader mode, and localized copy and
feedback. See [guide smoke coverage](../tests/smoke.mjs) and
[Dutch localization coverage](../tests/localization-smoke.mjs).

## Existing examples

- [Sudoku](../apps/web/src/SudokuGuide.tsx) shows rows, columns, and boxes,
  lets players fill a missing digit, and demonstrates holding a digit.
- [Nonograms](../apps/web/src/NonogramGuide.tsx) uses a partially solved 5×5
  board to teach marking and clue feedback with the real stroke helper. A
  text-only section explains how Color clues add a color to each run and how
  Quick Play supports Classic and Color variations.
- [2048](../apps/web/src/Twenty48Guide.tsx) starts with two mergeable tiles
  and uses the real board and move logic to teach movement and scoring.
- [Zip](../apps/web/src/ZipGuide.tsx) starts on a 5 × 5 board with four
  checkpoints and one wall, using the real path rules to teach tracing,
  exact-route dragging, tap-to-jump, and the final-number rule.
- [Minesweeper](../apps/web/src/MinesweeperGuide.tsx) starts with a fixed 6 × 6
  board and uses the real reveal, flag, and chord rules to teach the first safe
  square, numbers, and flag mode.
