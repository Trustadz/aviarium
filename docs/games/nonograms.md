# Nonograms

Status: shipped game with two variations, **Classic Nonograms** and **Color
Nonograms**. Phase 5 migrated Nonograms to the isolated cartridge runtime; it
was merged into `main` through PR #110 on 2026-12-26. On branch
`agent/platform-hint-panel` its strategic hint presentation moves to the
platform-owned strategic hint panel (runtime contract/protocol v3, approved by
the product owner on 2026-12-26 and awaiting owner review); game hint policy,
accounting, cooldowns and saved state are unchanged. This document records the
product and technical decisions for the game. Platform-wide rules are in
[rules for adding a game](../new-game-rules.md),
[the cartridge contract](../cartridge-contract.md) and
[the game contract](../game-contract.md). The platform hint panel change is
recorded in
[the platform hint panel decision record](../cartridge-contract-proposal-platform-hint-panel.md)
and [the platform-owned strategic hint panel](../platform-hint-panel.md). The
Phase 5 migration record is in the
[Phase 5 report](../cartridge-phase-5-report.md) and
[verification](../cartridge-phase-5-verification.md).

## Identity

- Public title: **Nonograms**. Route: `/games/nonograms`.
- Game id: `nonograms`. Package: `@aviarium/nonograms`.
- Nonograms is a **stable** game. It contains **beta content**: the Color Quick
  Play variation and the built-in Painted Aviary pack are offered only while
  **Show beta games** is enabled. The manifest declares this data only
  (`beta: true` on the Color choice and `betaPacks:
  ["nonograms-color-aviary"]`); Nonograms itself is not marked beta. Classic
  remains available. See [the decision record](../cartridge-contract-proposal-beta-and-conditional-quick-play.md)
  and [the migration report](../cartridge-phase-5-report.md).
- The game runs in the isolated cartridge package under
  `packages/nonograms/runtime/`; the framework-free domain layer remains in
  `packages/nonograms/src/`. Game-owned copy, including built-in pack text,
  Color names, guide-demo copy and hint content, lives in
  `packages/nonograms/locales/`.
- Variation is a property of a level's content, not a separate game id. A pack
  may mix Classic and Color levels.
- Input: keyboard, pointer, touch. E-reader: supported.
- Built-in packs: Sulphur-crested Cockatoos (Classic campaign) and Painted
  Aviary (six Color pixel-art puzzles).

## Player rules

### Classic

- Each row and column clue is a list of run lengths. Filled runs of one line
  are separated by at least one blank square.
- A line is fulfilled when its filled runs match its clues, wherever they sit.
  That is clue feedback, not a claim that the filled squares are correct.
- A cell is unmarked, filled, or marked blank. Blank marks are optional.

### Color

- Every clue also has a color. A filled square must use the color of its run.
- Different colors may touch. A color change starts a new run without needing
  a blank square. Two runs of the same color still require at least one blank
  between them.
- The palette is a fixed, named set (blue, orange, green, red, yellow, purple,
  teal, brown). A level stores the colors it uses in a stable order.
- The player chooses a palette color and fills with it. A different palette
  color replaces an existing fill; blank marks and other colors are preserved.
  The Color palette starts with a blank choice; blank cells use the same `×`
  as Classic. Erase works as in Classic.
- The board is solved when every line's colored runs match its clues exactly.
- Color names are included in the accessible cell and line labels. Color is the
  only visual color cue; a color-blind pattern mode is out of scope for this
  release.

## Content and saves

- A Classic puzzle is `{ rows: number[][], columns: number[][] }`.
- A Color puzzle adds `colors: PixelColor[]` and stores each run as
  `{ length, color }`. Clues are derived from built-in content; the picture
  notation uses `.` for blank and `b/o/g/r/y/p/t/n` for the palette.
- Save formats are versioned independently of content:
  - format 1: Classic marks `0` unmarked, `1` filled, `2` marked blank;
  - format 2: Color marks `0` unmarked, `1` marked blank, `2+` palette slot.
  - Legacy format 1 saves and levels keep their meaning. A Color level rejects
    a format 1 save and a Classic level rejects a format 2 save.
  - Ruleset 1 is unchanged.
- Color saves validate that every mark is inside the level's palette, that the
  board and undo history have the right length, and that `completed` exactly
  matches the clues. A completed attempt is still final; Reset clears only
  input.
- The game-owned save adds two optional hint fields. `hintCooldownPausedAt`
  freezes a hint cooldown while the platform holds the paused state, and
  `hintState` stores only an unresolved strategic deduction with its stage and
  revealed count. Historical saves without these fields still load: paused
  cooldown falls back to the previous wall-clock deadline, and no hint is
  invented. A completed run or an invalid/incompatible saved hint restores no
  hint. Reset drops `hintState` (the board change invalidates it) while keeping
  attempt identity, elapsed time, `hintsUsed`, cooldown, paused cooldown and
  pack fields.
- Level titles: newly generated v2 Classic levels use `Classic`; frozen v1
  Classic levels keep `Random puzzle`; v1 Color levels use `Color`; built-in
  and historical stored titles remain as stored. Historical generated Classic
  levels therefore still show `Random puzzle` in shared Continue/History until
  they are regenerated.
- Level presentation facts are `gridSize` (a text token such as `5x5`) and,
  for Color levels, `colors` (the palette count). `gridSize` renders as
  `5x5` (or `Grid size: 5x5`) because the presentation-fact token grammar
  disallows spaces and `×`; legacy surfaces showed `5 × 5`. Locally prepared
  runtime levels attach the same facts so offline History matches
  server-materialized levels; Continue uses the level title and difficulty on the
  same cached level. No completion facts are added: the legacy game
  had no leaderboard hint annotation, so `Hints used` remains a runtime-supplied
  result-sheet metric only.
- The leaderboard result supplies no seed code, so leaderboard rows do not show
  the generic copyable seed chip (unchanged from the legacy game; Share is
  available in play).

## Solver and verification

- `solvePuzzle` dispatches to the Classic bitmask solver or the Color line
  solver. Both use line deduction only; a level must be solvable without
  guessing before a built-in pack accepts it.
- The Color solver generates every legal placement of a colored line. Different
  colors may be adjacent; same-color runs receive a mandatory gap. It
  intersects placements across rows and columns until every cell is forced.
- Hints use the same placements. A hint reports a forced square and, for Color,
  the palette color or a blank mark. Hints never guess and never change the
  leaderboard value.
- A stored hint is revalidated by recomputing its line against the current
  board: every stored forced square must still be unmarked and forced to the
  same value, with the same technique. Unrelated marks keep the hint; marking a
  forced square, producing a conflicting line or changing the deduction
  invalidates it.

## Screen and interactions

- The runtime uses the shared `cds-gameplay-page` shell, `GameplayHeader` and
  shared `cds-button` variants. The header shows `Nonograms` as the primary
  heading and a context line such as `Quick Play · Medium · 10 × 10`,
  `Sulphur-crested Cockatoos · Cockatoo Egg · 5 × 5`, or
  `Painted Aviary · Blue Egg · 5 × 5 · 3 colors`. A timer appears on the right
  when the timer rule/preference applies. There are no statistics cards or
  progress line.
- The play screen fits the dynamic viewport. The board derives its cell size
  from both available dimensions, and on a phone it spans the full viewport
  width. Like Sudoku, the board and controls stay bottom-aligned on stacked,
  portrait and short landscape layouts so the playable area above the board has
  the maximum room for the platform-owned multi-stage hint panel overlay (which
  covers the platform top bar and runtime header, not the board). On wider
  desktop side-by-side layouts they float vertically centred while the hint
  panel remains above them. Rows have a fixed cell height, so a clue can never
  pull the grid apart.
- Classic clues are compact plain numbers. A completed line dims its clues; a
  conflicting line turns its clue numbers red and shakes them briefly. There are
  no check or exclamation symbols. The board has the usual blank `×` mark.
- Color clues are number boxes tinted with the run color. The text switches
  between white and near-black per theme so every token keeps a readable
  contrast. Empty lines show no clue box.
- Color puts the blank mark first in the palette, before the color choices.
  Blank cells use the same `×` as Classic. Empty lines show no clue at all. A
  completed line darkens its number boxes. A conflicting line shakes its clues
  for about 0.2s, without changing the clue colors.
- The Classic tools are Fill, Mark blank, Erase, Undo, and Hint. A Color level
  replaces Fill with a centered palette row: blank first, then the colors,
  followed by Erase, Undo, and Hint. Each color is a rounded-square swatch with
  a 44px tap target. Fill, Mark blank and Erase use shared toggle styling with
  `aria-pressed`; Undo is the shared secondary action.
- Drag paints multiple squares. Starting on a matching mark clears it. Undo
  reverses one stroke. A keyboard uses arrows to move, Space for the selected
  tool, X for a blank mark, and number keys 1–8 to fill with a palette color.
  `R` requests Reset, `P` requests Pause/Resume and Escape requests Back through
  the platform's control requests; while a hint is open, Escape closes only the
  hint from either the platform panel or gameplay focus.
- Pause hides the board, stops the clock and the hint cooldown, and unmounts an
  open hint panel; Resume continues the same attempt, the same remaining
  cooldown and, when a hint was open, remounts and refocuses the platform panel.
  Reset uses the platform
  confirmation, clears marks/undo/hint and keeps the attempt, elapsed time,
  `hintsUsed`, cooldown and pack fields. A solved attempt is not resettable.
  The platform owns both flows.
- Completion reports once and the platform result sheet owns the overlay. The
  board and controls remain rendered in place with real disabled semantics while
  the result sheet is open. The result sheet shows time and, when hints are
  shown, `Hints used`; grid size, colors, difficulty and pack stop are not
  additional result scores. Color is informational and the leaderboard remains
  fastest verified completion.
- Reader mode and reduced motion follow the shared rules. The color backdrop
  is faint during play so the clues and cells stay dominant. Reduced motion
  skips the shake; the clue descriptions and red Classic clue color still carry
  the conflict for assistive technology.
- The platform theme uses the legacy blue-grey game page (`surface`), the legacy
  blue tint (`tint`) for controls and the library card-art fallback, and a softer
  border, so the menu, settings, packs, History, guide and Library card keep the
  established Nonograms identity. The approved contract sets `--game-page` to
  the manifest `surface`, so the old cream-card-on-blue-page split cannot be
  represented as two platform surfaces; the game-owned runtime keeps cream
  paper/cells and blue clue boxes through internal `--nonogram-paper` and
  `--nonogram-clue` variables. Dark mode uses the legacy deep-navy page with the
  lighter card tone for fields/paper and the dark blue tint for card art.

### Hints

- Nonograms uses the game-placed shared strategic hint trigger and the
  platform-owned strategic hint panel (runtime contract/protocol v3, branch
  `agent/platform-hint-panel`). The platform panel is a non-modal overlay over
  the Aviarium top bar and the runtime header, positioned from the game-reported
  board top (`playAreaTop`) with an 8px gap above the board. It shows the
  technique title inline bold followed by ` – ` and the explanation in normal
  weight, the squares the line forces, and the exact square to fill or cross
  out. There is no panel lightbulb (the trigger keeps it), no action button that
  applies the deduction or solves the square, and no numeric countdown,
  carousel, padlock or drag handle; the player marks the square themselves. The
  panel never moves, resizes or covers the board or controls; the board and
  controls stay interactive, while the covered platform top bar (and affected
  notices) becomes inert/`aria-hidden` and the runtime header remains
  `inert`/`aria-hidden`/visibility-hidden. Its content scrolls internally on
  short, reader or 200%-text viewports. Like Sudoku, the board and controls stay
  bottom-aligned on stacked/portrait and short landscape layouts, maximising the
  playable area above the board, and float vertically centred on wider desktop
  side-by-side layouts. Pause, Reset, Share
  and the result state hide and unmount the panel; resume remounts and refocuses
  it. Escape from the platform panel or gameplay focus dismisses only the hint.
  Focus moves to the panel on open and returns to the gameplay document/trigger
  on ordinary close. The panel inherits the host player's manifest theme and
  maps reader-mode tokens; reduced motion removes its animations.
- The runtime publishes `client.hint(...)` snapshots (title/body, `playAreaTop`
  and stage/cooldown/glow/`nextShakeKey` fields) on hint state, stage, layout,
  pause and feedback changes, and handles `hintAction` (`close`, `previous`,
  `next`, `reveal`) intents. Snapshots are not sent per tick: the platform
  interpolates the cooldown ring and accessible label locally, and the game
  returns authoritative state after every intent. `nextShakeKey` drives
  non-motion feedback when a forward reveal is refused. The runtime does not
  render or style the panel.
- The Hint trigger opens or reopens the hint, keeps its active state while the
  panel is visible, always glows the existing panel, and never shakes or
  advances while open. Closed, it shows the non-numeric gradual cooldown fill;
  with no unresolved hint, a cooldown request shakes and starts nothing.
- Hint policy remains Nonogram-owned:
  - `hintsUsed` increments **once per newly requested hint**, not once per
    revealed stage. This preserves the historical accounting and result-sheet
    values; it is intentionally different from Sudoku's per-stage accounting.
  - Each newly revealed stage starts its own **eight-second** cooldown; a stage
    reset starts the next stage's cooldown. Forward progression and cooldown are
    pause-aware: Pause freezes the remaining time, Resume continues it, and the
    remaining cooldown survives reloads and full close/offline reopen through
    the attempt save.
  - The original hint, its revealed/viewed stages, open/dismissed panel, usage
    and remaining cooldown persist in the game-owned save. Restore preserves
    that state regardless of later board changes; relevance is evaluated only
    when the player presses Hint again. Dismissing, reopening or revisiting a
    revealed stage does not charge another hint or restart the cooldown.
  - While a hint is open, player moves (correct, incorrect, unrelated, notes or
    undo/redo) never close, replace or change it: the original deduction, stage,
    content, highlights and cooldown stay exactly as revealed. Pressing Hint
    while open only highlights the existing panel.
  - Closing the hint (Close/Escape) evaluates nothing and adds no correctness
    feedback; the original deduction and progression stay stored. On the next
    Hint press the game evaluates it against the current board: still relevant,
    including partially applied deductions, reopens immediately at the previous
    stage without additional charges or a cooldown reset; fully applied or no
    longer relevant clears it and requests a new hint, respecting any remaining
    cooldown. Reset and puzzle completion (including Auto Solve) clear the hint;
    normal completion keeps its normal result flow.
  - Conflict and no-hint messages are not deductions: they are not persisted,
    charged or cooled down. While open they are likewise not closed or changed
    by moves; closing discards them and the next Hint evaluates fresh.
  - Some packs turn hints off; a pack's `hints: false` rule hides the trigger
    and the `Hints used` metric even if the player preference is on. The
    nonogram `nonogramHints` (Hints) and `nonogramTimer` (Show timer) settings
    are edited in the platform-owned **Game settings** surface, not in Quick
    Play, and pack rules still override them.
- Reader/reduced-motion and 200% text behavior follow the platform panel rules
  (reader-mode panel tokens, non-motion feedback, internal scrolling and
  reachable close/navigation at 200% text and short viewports). The legacy
  card-based hint surface (which stayed open through forced-cell marks, forgot
  dismissed hints and used a numeric cooldown bar) is removed; the in-runtime
  shared panel introduced with Phase 5 was superseded by the platform-owned
  panel on branch `agent/platform-hint-panel`.

### Guide

- How to Play remains structured, localized content in the manifest and game
  locales. The `goal` interactive demo runs in the isolated `guide-demo` runtime
  mode using the real board/stroke helper and shared button variants; the host
  auto-sizes it with no nested scroll. The guide copy explains the keep-open
  hint/evaluation behavior, Color runs and the Quick Play Color variation.

## Built-in Painted Aviary pack

Six built-in levels, one chapter, played in order:

1. Blue Egg — 5 × 5, three colors.
2. Garden Frame — 10 × 10, three colors.
3. River Fish — 10 × 10, two colors.
4. Bottlebrush — 10 × 10, two colors.
5. Red Bird — 15 × 15, three colors.
6. Gum Blossom — 15 × 15, three colors.

The pack cover is generated from the same pixel art and is used on the catalog
card and chapter overview. The play backdrop is deliberately faded. The pack is
beta content: it is listed and openable only while **Show beta games** is on;
with beta off, a direct pack route does not open the pack. Pack levels and saves
already held remain as before.

## Quick Play and generated Color levels

- **Variation**, **Difficulty**, and (under Color) **Grid size** are the
  Quick Play controls; Hints and Show timer live in **Game settings**.
  **Variation** is hidden when it would only offer Classic (for example while
  **Show beta games** is off). **Grid size** is offered only while Color is
  selected; Classic hides it and Classic generation ignores a remembered size
  (and never receives it).
- **Color is beta:** its Quick Play variation, the Painted Aviary pack and the
  Grid size control it owns are available only while **Show beta games** is
  enabled. Classic is unaffected. With beta off, stale saved Color selections
  resolve to valid non-beta choices; hidden choices are not persisted. Color
  seed codes remain accepted regardless of the beta preference, and existing
  Color saves remain playable.
- Quick Play selection storage moved from the legacy single JSON key to the
  platform's per-field storage, so previous saved selections are not read and
  the form starts from the manifest defaults.
- **Classic** keeps its newer v2 generator: difficulty owns the board size
  (Easy 5 × 5, Medium 10 × 10, Hard 10 × 10 or 15 × 15, Extreme and Genius
  15 × 15). **Color** keeps the older v1 generator with its separate Grid size
  (5, 10 or 15) and Easy/Medium/Hard difficulties. Extreme and Genius are
  offered only under Classic; switching from Classic with Extreme/Genius
  selected to Color resolves to Hard (the approved nearest-valid-lower rule;
  the legacy game resolved to Medium).
- Quick Play, Play Seed and New game generate in the package worker. If a
  browser blocks or fails the Blob worker (restricted Firefox/WebKit settings,
  extensions or older engines), the runtime falls back to the same deterministic
  generator on the main thread instead of failing preparation; errors surface
  only when both paths fail.
- Quick Play Classic levels use the five measured difficulty tiers and a v2
  seed descriptor. Color difficulty controls the palette width: Easy uses two
  colors, Medium three, and Hard uses three or four. The generator draws
  overlapping pixel shapes, verifies the result with the Color line solver,
  and retries until it is solvable.
- The seed descriptor keeps generator version 1 for frozen Classic and Color
  boards and version 2 for Classic tiers. Existing Classic and Color seed codes
  regenerate the same boards; only a Color choice changes the generated board.
  A classic raw Quick Play request for v2 ignores the size field and defaults
  missing difficulty to Medium.
- Quick Play Color leaderboards use separate keys, such as
  `quick:color:10:Medium`, and display a **Color** platform badge. They never
  mix with Classic results. The per-puzzle cooldown includes the palette and
  runs. Beta declarations do not filter leaderboard boards.
- Daily Challenges remain Classic Nonograms.
- Share produces the existing `AVS1.` payload with the played Hints/Timer
  options; Play Seed accepts historical v1 and v2 codes, ignores sender
  options, and captures the receiver's current Game settings.

## Compatibility and non-goals

- Color leaderboard pack levels use the exact level revision, like every other
  pack level.
- No new game id, route, table, or scheduler is introduced. The platform pack,
  save, leaderboard, and challenge contracts are unchanged.
- The Phase 5 migration added only the two product-owner-approved optional
  manifest extensions for beta declarations and conditional Quick Play fields
  (limited to those extensions). Manifest schema version 2, package format 1,
  Nonograms' save formats/ruleset and seed formats are unchanged. Runtime
  contract version is now 3 (host supports contract/protocol versions [2, 3])
  for the platform-owned strategic hint panel on branch
  `agent/platform-hint-panel`; the Nonograms package version is 3. Cached
  contract-2 packages keep their embedded panel and protocol 2.
- Nonograms' legacy browser player, guide, hint drawer, quick-play worker,
  Color helper, stroke helper, CSS, messages and platform branches are removed.
  The migration adds a platform service-worker step that moves an existing
  legacy `aviarium-game-nonograms` download cache to the packaged runtime on the
  next online check; the new package is stored first, saves live separately,
  and the old cache is removed after success.
- Color-blind pattern cues are intentionally out of scope for this release.
- Nonogram results do not carry a leaderboard seed code; adding a generic seed
  chip/exact-board path is not part of this migration.

## Verification scenarios

- With **Show beta games** off, open Quick Play: confirm Variation and Grid
  size are absent, only Classic difficulty choices are offered, Classic puzzles
  generate in the worker and resolve by tier, and Painted Aviary is not listed.
- Enable **Show beta games**: confirm the Variation control returns, Painted
  Aviary appears, Color shows Grid size while Classic hides it, and switching
  Classic/Extreme or Classic/Genius to Color resolves to Hard. Confirm a saved
  Color selection falls back to Classic when beta is later disabled.
- Open Painted Aviary, confirm the cover and six levels, play Blue Egg, choose
  each palette color, fill squares, and confirm the colored clues and completion.
- Use a Color hint through all three stages and confirm the final instruction
  names the color; mark the named square (and some other forced squares first to
  check partial application). Confirm the hint offers no Apply/solve button,
  stays open without success feedback or a cooldown restart, and pressing Hint
  only highlights it. Make a wrong mark and undo it while open; the original
  hint, stage and highlights must stay unchanged. Close the hint while pending
  and press Hint again to confirm the previous stage reopens for free; complete
  the deduction, close it, and confirm the next Hint press replaces it with a
  new hint once the remaining eight-second cooldown permits. Make a wrong mark
  on a fresh hint, close it, and confirm the next Hint evaluates it as no longer
  relevant (showing the conflict/new hint) rather than reopening the old advice.
- With a hint open, confirm the platform panel overlays the top bar and runtime
  header, the top bar is inert/`aria-hidden` and the runtime header hidden, the
  board and controls stay stationary and interactive, focus moves into the host
  panel, and the panel shows the inline bold title / ` – ` / normal-weight
  explanation, upper-right close, revealed-stage navigation and dots, and no
  panel lightbulb or apply button. Close with the upper-right close and with
  Escape from both the host panel and gameplay focus, confirming only the hint
  closes and the top bar is restored. Since the top bar is covered while a hint
  is open, pause through the platform visibility lifecycle and confirm the panel
  unmounts, the cooldown freezes, and Resume remounts and refocuses it. At 200%
  text and a short viewport, confirm content scrolls inside the panel, close and
  navigation remain reachable, and the panel clears the board and controls.
  Check reader mode and reduced motion: readable panel tokens and non-motion
  feedback.
- Complete a row and a column and confirm their number boxes darken; create a
  conflict and confirm the affected clue rows/columns shake briefly, without
  an underline and without losing their colors.
- Switch to reader mode on light and dark themes and confirm the board remains
  usable with colored clue boxes and solid fills.
- Reload a Classic and a Color save and confirm the palette and marks restore;
  confirm historical saves without hint state restore no hint. Submit a forged
  completed save and confirm the server rejects it.
- Pause while a hint cooldown is running, wait, resume and confirm the same
  remaining cooldown (the panel unmounts while paused and remounts/refocuses on
  resume); close and reopen offline and confirm the open/dismissed hint,
  viewed/revealed stages, usage and cooldown return without a duplicate charge.
- Use Reset with confirmation and confirm marks/undo/hint clear while the
  attempt, elapsed time, `hintsUsed` and cooldown remain.
- Use Share and Play Seed with historical v1 Classic, v1 Color and v2 Classic
  codes; confirm receiver settings, error messages and no attempt before Start.
- Open Game settings, toggle Hints and Show timer, reload and confirm
  persistence; confirm a pack with hints off hides the trigger and metric and a
  new attempt captures current settings while an existing attempt keeps its own.
- Start a Classic and a Color Quick Play at each size and difficulty, confirm
  the generated board is solvable and its leaderboard is separate from Classic.
- Check 15 × 15 play at 390 × 844 and 812 × 375 with no scrolling or clipped
  controls, and confirm the shared header, platform hint panel and completed
  inactive controls.
- Check the guide's Color Nonograms section in English and Dutch and confirm the
  goal demo auto-sizes.
- Confirm the legacy `aviarium-game-nonograms` download cache migrates to the
  packaged runtime on an online check and the old cache is removed.
