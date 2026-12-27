# Interactive How to play guides

Every game supplies structured, localized How to Play instructions and exposes
**How to play** from its menu. Aviarium owns the guide page, navigation, layout,
styling and presentation. The game owns the instructional content and, when
provided, how its practice example works.

Interactive demonstrations are optional. Written instructions render from
manifest and locale data, including offline, without starting the runtime. A game
without demonstrations needs no demo components, runtime demo mappings,
placeholder implementations or `guide-demo` runtime mode.

## Design the lesson

These rules apply to interactive demonstrations when a game provides them.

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
  [`cartridge.manifest.json`](cartridge-contract.md). Every game needs at least
  one section with a localized title and localized paragraphs; each section has
  an optional demo id. The `how-to-play` menu action and `guide` capability flag
  are mandatory. Interactive demonstrations remain optional.
- A game that declares interactive demonstrations declares their ids in the
  manifest's `guide.demos`, adds game-owned example components alongside its
  runtime entry and exports them through its runtime demo map. No game remains
  on the legacy browser adapter path; its unused guide-demo shell is scheduled
  for Phase 9 removal. The repository test checks that declared demo references
  and runtime/adapter exports match. A new game must not add a legacy guide
  adapter. A game without demos adds no demo components, mappings or
  placeholders and does not declare the `guide-demo` runtime mode.
- Add game-owned English and Dutch guide copy to the package's locale resources.
  Use `{ source: 'game', key }` references in the manifest; platform standard
  labels stay in the platform messages. The platform merges game resources into
  its translation catalog.
- Aviarium renders the sections in order and exposes **How to play** from the
  game menu at `/games/<id>/how-to`. The written instruction page renders from
  static manifest/locale data and works offline without launching the runtime.
  Reuse the guide layout and feedback styles; runtime-migrated examples use the
  current design-system button variants and standard labels; the
  [legacy guide styles](../apps/web/src/game-guide.css) are unused by any game
  and are scheduled for Phase 9 removal. The game supplies its board-specific
  styling.
- The shared guide header shows the game's Library card art by default. A game
  can provide `wideArt` for a wider composition in the guide and any Featured
  slide. Keep the subject readable in the compact mobile crop.
- Runtime-migrated guide demo components, when provided, execute in the isolated
  demo runtime; the unused legacy adapter demo shell is scheduled for Phase 9
  removal. Guide demos must not create attempts, saves, completions, leaderboard
  entries or Challenge claims.

## Match supported inputs and presentation modes

- Make the practice action reachable by keyboard and touch where the game
  supports them. Provide a keyboard equivalent for gestures such as holding,
  swiping, or dragging. Use descriptive control names, visible focus, and
  `aria-pressed` for toggle controls.
- Runtime-migrated guides use the shared design-system button variants: filled
  primary inputs, outlined secondary actions, and outlined toggles with the
  shared active state. Do not reimplement their borders, radii, typography or
  interaction states. Games retain appropriate sizing and arrangement.
- Announce outcomes with `role="status"`. Use text, symbols, or borders so
  progress and errors remain understandable in reader mode. Respect reduced
  motion when the board shares animated components.
- Use the shared responsive layout. The guide can scroll vertically, with its
  examples and controls reachable on a narrow phone without horizontal
  scrolling. At wider widths, text and examples can sit side by side.
- Do not set a fixed height on an isolated guide example and do not create a
  nested scroll inside it. The platform host sizes the example iframe to the
  demo document's natural height. Examples must grow for translated copy,
  enlarged accessibility text and wrapped controls; the main guide page scrolls
  normally. This is a platform-host layout mechanism, not a game protocol
  addition.

## Verification

Every game needs browser coverage that opens **How to play** from the game menu,
shows the localized written instructions, works offline, does not start the game
runtime for that text, and returns to the menu.

When interactive demonstrations are declared, also perform the taught action and
check the visible outcome, reset, and return to the menu. Exercise the inputs the
lesson teaches, including a keyboard path and touch where supported. Check narrow
viewport fit, reader mode and localized copy and feedback. Check that the example
frame tracks its content height with no nested scroll, including the longer Dutch
held-number example. See [guide smoke coverage](../tests/smoke.mjs) and
[Dutch localization coverage](../tests/localization-smoke.mjs).

## Existing examples

- [Sudoku](../packages/sudoku/runtime/RuntimeSudokuGuide.tsx) shows rows, columns, and boxes,
  lets players fill a missing digit, and demonstrates holding a digit in the
  isolated runtime.
- [Sokoban](../packages/game-sokoban/runtime/RuntimeSokobanGuide.tsx) teaches a
  legal push, a blocked push and undo with the real board and shared input
  variants in the isolated runtime.
- [Nonograms](../packages/nonograms/runtime/RuntimeNonogramsGuide.tsx) uses a
  partially solved 5×5 board in the isolated runtime to teach marking and clue
  feedback with the real stroke helper. The written guide explains the shared
  hint panel, how Color clues add a color to each run, and how Quick Play
  supports Classic and Color variations.
- [2048](../packages/game-2048/runtime/RuntimeTwenty48Guide.tsx) starts with
  two mergeable tiles and uses the real board and move logic to teach movement
  and scoring in the isolated runtime.
- [Zip](../packages/game-zip/runtime/RuntimeZipGuide.tsx) starts on a 5 × 5
  board with four checkpoints and one wall, using the real path rules to teach
  tracing, exact-route dragging, tap-to-jump, and the final-number rule.
- [Minesweeper](../packages/game-minesweeper/runtime/RuntimeMinesweeperGuide.tsx)
  starts with a fixed 6 × 6 board and uses the real reveal, flag, and chord
  rules to teach the first safe square, numbers, and flag mode in the isolated
  runtime.
