# Cartridge migration Phase 4 report

Status: **Phase 4 is approved by the product owner (2026-12-23) after confirming that historical Sudoku saves and previously shared seed codes remain compatible. That compatibility is covered by dedicated automated tests and final verification. Phase 4 was merged into `main` through PR #108; Phase 5 has not started.** The product owner expanded Phase 4 to establish shared gameplay
presentation for Sudoku and Sokoban, then refined the strategic hint panel, Play
Seed intake, per-game settings, guide examples, menu icons and challenge Back
behavior. The product owner accepted the Share dialog/backdrop, the closed
Hint-button cooldown fill, the shared game-menu Back priority and the
completed-game inactive-control layout, and rejected the 2026-12-23 carousel
prototype. That carousel and its code, styles, tests and documentation were
removed. The approved hint work is a single compact shared panel plus
game-owned persistence of the unresolved hint, revealed/viewed stages, panel
open/dismissed state, usage and remaining cooldown. Phase 4 acceptance is
complete. Phase 5 has not started. The branch starts from the latest
`main` at `396014d` (the Phase 3 merge). The product owner separately approved
the optional per-choice `requires` manifest extension for dependent Quick Play
options on 2026-12-22; it remains implemented. This round adds no platform–game
contract change; no runtime-protocol, seed-format or executable game-contract
change was made. Sudoku's game-owned save version remains 1 and gains an
optional hint-state field; historical saves load without it.

### 2026-12-23 simplified hint, persistence and lifecycle refinement

- The product owner rejected the earlier carousel prototype. It was removed
  completely (code, CSS, tests and current guidance): no neighbouring-card
  previews, nested cards, padlocks, resistance/bounce or carousel tracks. The
  current shared panel is one container with a compact title row (lightbulb,
  technique name and dedicated non-overlapping close), an explanation area
  taking the remaining height, and a compact bottom row of previous/next arrows
  with centred stage dots. Arrows have no separate backgrounds or borders and
  are hidden without shifting the layout when no corresponding stage exists. The
  forward arrow retains the circular cooldown ring and no numeric countdown.
  Simple swipes, previous and keyboard left/right revisit revealed stages only;
  the forward control is the only progression action. Stage changes use a
  subtle content transition.
- The Hint button behavior accepted by the owner is preserved: while the panel
  is open, pressing Hint always glows the existing panel and never shakes or
  advances; while closed, the remaining cooldown fills the button from the
  bottom without numeric text or dimension changes; an unresolved hint reopens
  immediately, while no unresolved hint gives shake feedback and starts
  nothing.
- Hint persistence is now game-owned attempt state, not a separate hint store.
  Sudoku saves the unresolved hint identity and origin, revealed and viewed
  stages, open/dismissed panel, remaining cooldown and usage count in its
  existing save. On restore the game revalidates the identity against the
  restored board. Historical saves without hint state, and invalid or completed
  hints, restore no hint and invent no previously revealed information. The
  existing platform save/restore/sync infrastructure stores the data; no new
  runtime message or platform–game contract was added. A full app close and
  offline reopening restores the same hint presentation; a dismissed panel
  stays dismissed and its Hint button reopens the unresolved hint without
  duplicate charges or a cooldown reset.
- Share uses the shared platform modal infrastructure: a native dialog gives a
  full-viewport top-layer backdrop, covers the gameplay toolbar/header/board/
  controls, makes background content inert, traps focus and handles Escape. The
  dialog itself remains visible; focus returns to the gameplay frame after it
  closes. Reset uses the same platform modal. These improvements are preserved.
- Completed Sudoku and Sokoban retain their gameplay controls in place and
  inactive, with stable board/control geometry; every obsolete interaction is
  disabled with real disabled semantics while the platform result sheet is open.
  The platform does not inspect or manipulate cartridge DOM. These improvements
  are preserved.
- Shared game-menu layout keeps Back interactive across its complete hit area
  where decorative title/mascot artwork visually overlaps it. Both migrated game
  menus are covered. This improvement is preserved.
- No platform–game contract extension was added in this round. The approved
  optional Quick Play dependency extension remains the only manifest-schema
  change from the preceding round.
- A post-approval CI browser run failed the secondary-control geometry check.
  The cause was deterministic, not random: CI Chromium falls back to
  `DejaVu Sans`, where `Auto notes` wrapped and made its row one CSS pixel
  taller. The Sudoku tools now use tighter horizontal padding and icon gap so
  the label stays on one line; the smoke explicitly checks that line count and
  allows one CSS pixel of grid-geometry rounding. The focused test and the full
  browser suite are verified under Playwright Chromium with DejaVu Sans. A
  second CI run exposed a separate test race: the reset check waited for any
  empty cell instead of the cell it had just filled. It now waits for that
  specific cell to be empty before asserting, removing the timing dependence. A
  third CI run exposed a share-focus assertion reading the active element before
  the deferred post-modal focus restoration frame; it now waits for the gameplay
  iframe. The digit-entry setup also polls the entered value before reset. A
  fourth CI run exposed an unrelated-move baseline read that still held the
  pre-pause cooldown deadline; it now waits for the post-resume checkpoint before
  comparing the deadline.

## Authorization and baseline

- The required documents were read before implementation: `AGENTS.md`,
  `AGENTS.local.md`, the migration specification, the cartridge contract, the
  deferred-work record, and the Phase 2 and Phase 3 reports and verification
  records.
- Phase 4 uses the approved v2 contract and existing game contract: runtime
  modes, the `prepared` seed-review handoff, manifest presentation facts,
  `GameDefinition.presentation` hooks, standard controls and standard platform
  labels. The separately approved optional per-choice `requires` extension is
  the only new manifest field in this round; no runtime mode, protocol message
  or fact type was introduced.
- The browser no longer imports Sudoku's game definition or legacy player.
  `apps/server/src/cartridge-adapters.ts` is the only platform import of the
  Sudoku package, matching Sokoban.
- The expanded presentation authorization covers Sudoku and Sokoban only. It
  authorizes the shared gameplay header, standard control variants, layout and
  clipping fixes, documentation and conformance tests. A subsequent Phase 4
  authorization refines the shared strategic hint component and applies it to
  Sudoku, including Hint/progression roles, per-stage cooldowns, accounting,
  header-slot layout and Sudoku's secondary control grid and number layouts.
  Neither authorization migrates or modifies the remaining four games (Zip's
  simpler hint and Nonograms' current hint stay untouched) and neither
  authorizes a platform–game contract, runtime-protocol, manifest or
  save-format change.

## What Phase 4 delivered

### Isolated runtime and lifecycle

- Sudoku now runs in `packages/sudoku/runtime/` as a self-contained package
  with a main module, declared worker, bundled styles and package version 2.
  The package declares gameplay, review, seed-review and guide-demo modes.
- `RuntimeSudoku.tsx` owns the board, selection, notes, auto notes, undo/redo,
  digit holding, lives, completion wave, share data, result submission, test
  completion, reset and settings-driven rendering. The platform owns the top
  bar, Pause/Resume, Reset confirmation, Share sheet, Auto Solve visibility,
  pause overlay, dialog suspension, result sheet and navigation.
- Pause hides the runtime from view and assistive technology through the
  platform shell. The runtime stops the active clock, freezes hint cooldowns and
  preserves the same attempt for Resume. Leaving destroys the runtime; runtime
  identity, checkpoint, result, new-game and shutdown messages use the existing
  validated protocol.
- The shared `cds` conventional button styling is used for Sudoku's number pad
  and tool controls, and the guide's buttons, while the board remains
  game-owned.

### Worker-backed generation, seed review and sharing

- Quick Play and seed review generate in the package's declared
  `sudoku-quick-play` Blob worker, online and offline. The browser does not call
  the server Quick Play endpoint for a runtime launch.
- The seed-review mode validates shared `AVS1.` codes, rejects unknown board
  fields, reports unsupported versions and invalid options, and returns a
  complete prepared level through the existing `prepared` handoff. No board
  preview is rendered by seed review. The refined Play Seed screen does not
  expose board-generation parameters; the raw code is owned by the game.
- Share produces the platform seed code from the generated level, difficulty,
  Mini variation and played options. The `AVS1.` format and the historical
  options it carries are unchanged. Play Seed replay uses the game, seed,
  generator version, board/variation and difficulty identity in the code, while
  the receiver's current per-game settings govern the new attempt; sender
  options are not adopted. Historical stored leaderboard seed codes remain
  readable; new leaderboard share codes use the same `AVS1.` format.

### Saves, historical levels and compatibility

- Existing Sudoku save format, level IDs, revisions, rulesets (Classic,
  Diagonal and Mini), generator version 2 and pack revision fields are
  unchanged. Historical saves without newer fields still load.
- The game-owned save schema adds an optional `hintCooldownPausedAt` field so a
  paused hint cooldown resumes with the same remaining time. Older saves omit
  it and keep their previous wall-clock deadline.
- Newly generated Mini Sudoku levels use the localized `Mini Sudoku` title and
  new Classic generated levels use `Classic`; the seed-derived ID, ruleset,
  grading and generator version do not change. Historical level titles remain
  as stored. The platform Continue label uses the generated title and
  difficulty, preserving the previous two-line detail.
- The generated game metadata carries the game-owned favorite preference key
  from the existing preference schema, so Sudoku keeps its historical
  `favorite` key and Library favorite state after the legacy adapter is removed.

### Packs and progression

- Pack APIs now include server-materialized levels and platform-resolved
  leaderboard board keys with the pack revision. The browser caches them with
  the pack, so shared pack surfaces and offline playback do not execute a game
  definition. This is platform pack data, not a game-facing contract change.
- Generic runtime pack presentation resolves built-in pack text through
  Sudoku's game locales and uses platform rule vocabulary. Sudoku supplies
  authored pack-level difficulty facts and a pack difficulty-range fact, plus
  completion `hintsUsed` facts. Historical records without facts keep their
  fallbacks.
- Pack playback, chapter unlock, progression, exact-level leaderboards and
  standings continue to work. Sudoku's platform challenge-row theme now comes
  from the manifest palette instead of a game-specific CSS block.
- The leaderboard hint annotation now uses the declared presentation fact and
  reads `Hints used: N`; results saved before facts were recorded show no hint
  tag. The previous `No hints` / `N hints` / `Hints off` / `Not recorded` tag
  wording is not part of the migrated presentation.

### Play Seed and strategic hint presentation

- Shared strategic hint presentation lives in
  `packages/cartridge-design-system`: `StrategicHintTrigger` and
  `StrategicHintPanel` replaced the initial drawer and separate cooldown bar
  under the expanded Phase 4 direction described below. Sudoku owns the solving
  logic, explanations, stage content and highlighting, validation, stage
  counts, game-configured per-stage cooldown durations, accounting and
  cooldown policy.
- Each newly revealed hint stage starts its own cooldown with the game's
  configured durations (10 seconds per stage in this implementation). Pause
  freezes the cooldown; Resume continues with the same remaining time. The
  remaining time survives reloads and closing while paused through the existing
  attempt save. The save format is unchanged.
- The compact panel temporarily replaces the gameplay header and timer above the
  board and never resizes or covers the board or controls. Conflict,
  unsolvable and no-deduction messages, elimination application and all three
  visible stages are preserved. The detailed hint lifecycle, feedback,
  accounting and layout evidence is below.

### Platform surfaces, accessibility and localization

- Challenge rules are merged into the runtime preferences by the platform
  shell, so Daily Challenge aid overrides apply to the runtime.
- The platform shell retains replay labels and back labels, and the runtime
  shell keeps the Legacy-style heading, pack art, difficulty/lives/timer
  presentation, reader and reduced-motion behavior.
- Sudoku's game-owned player, hint, guide and built-in pack copy now lives in
  `packages/sudoku/locales/`. Shared duplicated platform strings were removed;
  shared navigation and control labels remain platform-owned. The generated
  registry still merges game locales for shared surfaces.
- Keyboard, pointer and touch input, long-press held digits, arrow-key
  navigation, focus styling, ARIA labels, reader mode, dark mode and reduced
  motion are covered by unit and browser checks.

### Shared gameplay header and standard controls (expanded Phase 4 scope)

- A shared `GameplayHeader` and `cds-gameplay-page` shell now live in
  `packages/cartridge-design-system`. Sudoku and Sokoban render them inside
  their isolated runtimes. **Ownership decision:** the header is a shared
  design-system component rendered inside the runtime, not a platform-rendered
  surface. The runtime already owns the live timer and score, so this avoids
  continuous runtime protocol messages while keeping the platform top bar,
  pause screen, dialogs, result sheet and navigation platform-owned. The
  implementation follows the existing shared-component boundary and requires no
  contract change.
- The header is a compact two-column layout. The game name is the primary
  heading; the subtitle carries Quick Play/Daily challenge, difficulty,
  pack/level and applicable board metadata (and a limited-life count where
  needed). A compact timer with the shared icon and `m:ss` formatting sits on
  the right; an optional score appears underneath in smaller type. The stats
  column is omitted entirely when neither applies.
- Sudoku now reads `Sudoku` / `Quick Play · Medium`, with `Mini Sudoku` and life
  information in the same context line. Daily challenges and pack levels use
  the same hierarchy (`Daily challenge · …` or pack title · level title ·
  difficulty). The old eyebrow/title/difficulty-badge/clock row is removed.
- Sokoban now reads `Sokoban` / `Quick Play · Easy · 6 × 7` (width × height) with
  the timer on the right. The `Time` and `Eggs home` statistic cards, the
  "Puzzle status" and "Move" panel headings and their dividers are removed. The
  board already communicates eggs home; the timer is in the header.
- Shared button variants are used throughout the migrated gameplay surfaces:
  Sudoku numbers and Sokoban direction arrows are filled primary inputs; Undo,
  Redo, Erase, Hint and Sokoban Undo are outlined secondary actions; Notes (and
  other toggles) use the outlined control with the shared `aria-pressed` active
  state. Guide examples use the same variants where they model primary inputs
  or toggles. Theme colours remain game-specific.
- The shared design system owns border, radius, typography, spacing, focus,
  disabled and active treatments, icons/terminology conventions and touch
  targets. Games retain control selection, arrangement, appropriate sizing,
  mechanics and functionality. Sokoban is the first migrated game to drop
  statistics cards rather than the board-derived progress display; Sudoku keeps
  its necessary life count in the context line.
- Equivalent action terminology uses `Undo`; new player and guide controls no
  longer read `Undo move`. The platform retains the `Undo move` label only so
  previously downloaded Sokoban packages keep rendering; new work uses `Undo`.
  The Dutch guide copy now refers to `Ongedaan maken` to match the shared label.
- The shared page shell owns safe inner spacing from the cartridge viewport.
  This fixes the reported Sudoku title clipping at the rounded cartridge edge
  and the bottom Hint control being flush with/clipped by the viewport. Both
  games now keep their content inset and their bottom controls above the close
  button, verified at 393×852.
- New permanent guidance is in the design-system README, the new-game rules,
  the cartridge contract/architecture, the testing guide and `AGENTS.md`.
  Conformance tests require runtime gameplay surfaces to use the shared header
  and page shell and check control variants, active state, terminology and
  viewport clipping.

### Strategic hint panel and Sudoku control layout (expanded Phase 4 scope)

> The 2026-12-23 simplification round above supersedes this section's hint-panel
> layout, Hint-button behavior and hint-state persistence. It is retained as the record of the
> 2026-12-22 round; see the current architecture/hint documentation and the
> 2026-12-23 section for the simplified panel, hint persistence, trigger fill,
> Share modal and completed control lifecycle. The rejected carousel prototype
> is not the accepted design and its implementation was removed.

- The shared `StrategicHintTrigger` and `StrategicHintPanel` replace the earlier
  drawer and separate cooldown bar. The panel is a compact, non-modal dialog
  that focuses itself; Close and Escape dismiss only the panel. It contains the
  lightbulb, technique title, body, close control and a three-dot navigation
  row with previous and forward arrows; the forward arrow has a circular
  cooldown ring. Elimination hints may retain a final explicit `Apply
  deduction` action. There is no visible countdown text, old progression
  fill/time button, drag handle, hints-used counter, eyebrow or separate
  cooldown bar.
- The runtime places the panel in the available space above the board,
  measured against both the board and gameplay controls, and hides and inerts
  the gameplay header/timer while it is open. The header returns on close. The
  board and controls keep their geometry through opening,
  dismissal/reopening, stage navigation and resolution; the panel never covers
  them. The panel fills the available header space and its content scrolls
  internally when needed at 393×852, phone landscape and desktop; the wide
  layout places the body beside the title with the navigation row below.
- The three stages remain a named technique, board highlights, then the exact
  placement or elimination. Stage content is revealed without auto-application;
  value hints leave the placement to the player and elimination hints retain
  their explicit action. Each new stage increments `hintsUsed` once and starts
  its own game-configured cooldown (`hintStageCooldownMs`, 10 seconds per stage
  here, selected with `hintCooldownForStage`). Revisit/dismiss/reopen do not
  charge or restart the cooldown; cooldown only restricts new information.
  Swiping and the previous arrow only revisit revealed stages; the forward
  arrow is the only way to reveal the next stage. The Hint button opens,
  reopens, highlights or shakes and never advances; it remains active-looking
  while the panel is open and gives unavailable feedback.
- The navigation row keeps its position as actions become available or
  unavailable. Cooldown time is shown by the circular ring, not visible digits,
  and is pause-aware and continues after the suggested move. The hint state
  includes the viewed stage and the highest revealed stage while the existing
  saved count and cooldown remain persistent; no save-format change is made.
  Hint content and stages are runtime session state. The panel content scrolls
  at 200% text without moving the board/controls.
- Hint targets use a subtle contrasting cell background and a solid outline at
  the cell perimeter, not dashed lines through candidates. Automatic and
  manually entered notes remain legible; a specific candidate is emphasised
  where a deduction eliminates it. Selection, matching digits, conflicts and
  hint targets remain distinguishable. This behavior is verified in light mode
  and dark reader mode with notes.
- The shared component owns presentation, navigation, swipe handling,
  cooldown visualization, feedback and accessibility. Sudoku owns solving,
  content, stage highlighting, validation, stage counts, viewed/revealed state,
  cooldown durations/policy and accounting. No platform–cartridge message,
  manifest field, runtime protocol or save format changed. Zip's simpler
  next-step hint and Nonograms' current hint remain untouched.
- Sudoku's secondary controls are exactly two equal-width, equal-height rows of
  three: `Undo`, `Redo`, `Notes` / `Auto notes`, `Erase`, `Hint`. `Auto notes`
  no longer spans columns and does not push the Hint control onto another row;
  the Hint button occupies the sixth cell. Mini uses a 3×2 number pad and
  Standard uses a 5-top/4-bottom centered number pad. Touch targets remain at
  least 44 px; the shared compact button variant fits the controls at phone
  sizes.
- Glow on reveal/reopen and the short horizontal shake are one-shot and never
  loop. Reduced-motion and reader mode remove the motion while keeping colour
  and status feedback. The header/timer replacement, panel focus, close/escape
  and scrolling behavior also hold in reader mode.
- The shared component owns presentation, progression/cooldown visualization,
  feedback and accessibility. Sudoku owns solving, content, stage highlighting,
  validation, stage counts, cooldown durations/policy and accounting. No
  platform–cartridge message, manifest field, runtime protocol or save format
  changed. Zip's simpler next-step hint and Nonograms' current hint remain
  untouched.
- Tests cover the shared panel/trigger structure; each stage use, independent
  cooldowns, pause-aware time, dismiss/reopen, Escape dismissal, unrelated-move
  persistence, invalidation, resolution, a fresh hint after the cooldown,
  feedback, accounting, header replacement, stable board/control geometry and
  cooldown-counter width, internal scrolling at 200% text, both number layouts,
  the six-cell tool grid and reduced-motion/reader behavior. Permanent guidance
  was updated in the design-system README, `AGENTS.md`,
  architecture/contract/new-game/testing
  docs, the deferred-work record and the changelog fragment.

### Legacy removal and enforcement

- Removed Sudoku's legacy browser player, grid, hint drawer, guide, menu,
  quick-play worker, browser generation module, completion/copy helpers and
  tests. Removed its platform player/board/hint/guide CSS and duplicated
  platform messages that were no longer shared.
- `architecture-config.ts` now lists only the server adapter for Sudoku, marks
  `packages/sudoku/runtime/` as game runtime UI, and classifies Sudoku's runtime
  CSS as game CSS. The browser legacy definition map has four games; Sudoku and
  Sokoban are runtime games.
- Sokoban's runtime, guide, packs-less surface, controls and isolation checks
  still pass. The full browser suite includes the Sokoban smoke and runtime
  prose checks.

## Compatibility and behavior notes

- The approved manifest extension is the only contract change: an optional
  per-choice `requires` declaration on Quick Play generation options. The
  runtime protocol, presentation fact schema, seed format, platform save
  envelope and executable game contract are unchanged. Sudoku's game-owned save
  version remains 1 and gains an optional hint-state field; historical saves
  load without it. Sudoku uses existing boolean/string/number fact support,
  existing presentation hooks and the existing prepared/seed-review messages.
- Old saves continue to load. New saves may include `hintCooldownPausedAt` and
  an optional game-owned `hintState`. The Sudoku save version remains 1; saves
  without `hintState` keep loading and restore no invented hint. The hint state
  carries the unresolved hint identity and origin, revealed/viewed stages,
  open/dismissed panel, remaining cooldown and usage. The platform's existing
  save/restore/sync path stores it; no runtime protocol or platform–game
  contract changed.
- The new Sudoku package uses the shared trigger/panel. Previously downloaded
  packages keep their older hint UI and remain playable. Zip's next-step hint
  and Nonograms' current hint presentation are unchanged.
- As directed, Sudoku's game-owned `hintsUsed` now counts each newly revealed
  stage (one for the initial hint and one for each progression reveal). This
  reuses the existing save field and the existing `Hints used` completion fact;
  the result-sheet and leaderboard presentation is unchanged. Historical
  attempts and leaderboard rows are not recalculated, so a run from the new
  package can report more uses for a fully revealed hint than the previous
  one-per-hint accounting. The per-stage durations are game configuration
  (`hintStageCooldownMs`), not a manifest or contract field.
- Historical leaderboard results that already stored an `AV2`-style seed code
  keep that stored value. New results use `AVS1.` codes that seed review can
  parse.
- Shared pack surfaces now expect server-materialized pack `levels` and
  `boardKeys` when present. Cached packs from older builds may lack them; an
  online pack refresh supplies them, and legacy adapters keep their browser
  fallback. Offline playback of a newly cached runtime pack works.
- Previously downloaded runtime packages keep their older bundled header and
  controls and remain playable; `Undo move` remains in the platform vocabulary
  for that compatibility path. New packages use `Undo`.
- Gameplay headers no longer use the old Sudoku eyebrow/title/badge row or the
  Sokoban status statistic cards. This is an intentional presentation change
  under the expanded Phase 4 authorization, not a gameplay, save or scoring
  change. The `Puzzle status` and `Eggs home` game-owned labels were removed
  from the new Sokoban package; older cached packages retain their own copies.
- Platform-owned game-menu mascot sizing and a small amount of marketing copy
  that names Sudoku remain shared-surface styling/copy, matching the Phase 3
  treatment. No Sudoku game implementation or browser adapter remains.

## Owner review notes

- The final elimination stage retains the existing explicit `Apply deduction`
  action. It is not automatic and does not advance the hint. Value hints show
  the placement and require the player to enter the digit. This preserves the
  prior gameplay while meeting the no-auto-apply direction. The owner
  accepted this arrangement at Phase 4 approval.
- Hint content, identity, revealed/viewed stages, open/dismissed panel, usage
  and remaining cooldown are now game-owned attempt state. They survive
  dismissal, reopening, navigation, time passing, app close and offline resume
  through the existing save path. Restoration revalidates the identity against
  the restored board; historical saves without the optional hint state restore
  no hint. This was the main compatibility decision; it is confirmed at Phase 4
  approval.
- Per-stage cooldown durations are game constants (`hintStageCooldownMs`), not
  manifest, pack or level configuration; making them per-pack/per-level would
  require a contract change. The implementation keeps 10 seconds per stage.
- The hint-panel direction introduced no platform–game contract, runtime
  protocol or manifest-schema change. Sudoku's game-owned save gains the
  optional `hintCooldownPausedAt` and `hintState` fields; the save format version
  stays 1 and historical saves load. Zip's next-step hint and Nonograms'
  current hint UI are intentionally untouched.

## Compatibility confirmation (2026-12-23)

- **Historical Sudoku saves.** The Phase 3 save shape — format 1, with optional
  hint fields absent and no `hintState`/`hintCooldownPausedAt` — still parses
  and prepares through the ordinary save path.
  `packages/sudoku/src/runtime-helpers.test.ts` loads a pre-hint-state save,
  retaining its board and `hintsUsed`/`hintCooldownUntil` while returning no
  `hintState`; `packages/sudoku/src/hint-state.test.ts` confirms saves without
  hint state restore no invented hint. The existing minimal historical-save
  schema test remains. `aids` continue to resolve from the attempt's current
  preferences, as before. Loading a historical save does not invent or rewrite
  hint state.
- **Previously shared seed codes.** The shared `AVS1.` payload and the
  supported Quick Play seed version 2 are unchanged. Fixed pre-Phase-4 Classic
  and Mini payloads parse to their original descriptors and regenerate the same
  board and quick-play IDs (`packages/sudoku/src/runtime-helpers.test.ts`).
  `tests/sudoku-smoke.mjs` opens a fixed previously shared Classic code through
  the platform Play Seed screen and verifies its exact historical board;
  existing coverage still verifies that sender options are not adopted. Version
  1 remains unsupported exactly as before; no previously supported version was
  dropped.
- **Verification.** `npm test` passes 384 tests; the full browser suite and the
  repository checks pass. Final package and preview details are in the
  [Phase 4 verification](cartridge-phase-4-verification.md).

## Performance measurements against the Phase 3 Sudoku

Measured in headless Chromium on the development VM against the production
build. Legacy and runtime launches were interleaved over five runs, each with a
fresh browser context and a second launch in that context. Values are medians
for Quick Play Classic Medium; heap is Chromium's `Runtime.getHeapUsage` after
the board is visible. The VM load average was about 10 during the final run, so
absolute times are higher than an earlier quieter sample; the relative launch
overhead remained roughly 0.3 s.

| Metric | Legacy Sudoku (Phase 3) | Runtime Sudoku (Phase 4) |
| --- | ---: | ---: |
| Cold: game-menu load to board visible | 982 ms | 1,331 ms |
| Cold: Start puzzle click to board visible | 124 ms | 459 ms |
| Warm: game-menu load to board visible | 844 ms | 1,181 ms |
| Warm: Start puzzle click to board visible | 120 ms | 452 ms |
| JS heap after board, cold | 10.93 MB | 17.45 MB |
| JS heap after board, warm | 17.15 MB | 9.29 MB |
| Game-specific lazy assets | 159,201 B (`Player` 18,940 B + worker 140,261 B) | 587,331 B package (main 419,673 B + worker 141,792 B + style 25,866 B) |

The runtime adds roughly 0.2–0.35 s to the measured launch path and its
self-contained package is about 3.7× the legacy lazy player + worker assets
because it carries the runtime, React and shared design system. The shared
header/page/control and refined hint/settings presentation changes add markup
and CSS but no runtime protocol traffic. The package column uses the final
simplified-hint generation `504bb1028cc90e37`; launch timings and heap above were
measured before the refinement additions and are retained as historical
measurements, not as a claim about the final package. Cold heap includes package
activation; warm heap is lower after the cached package is reused. The legacy
player relied on the platform shell's shared React bundle and CSS. No
regression was measured in Sudoku generation time; the same v2 worker code is
used.

## Preview and manual play-testing checklist

The product owner approved Phase 4 on 2026-12-23 after reviewing this preview
and confirming historical-save and shared-seed-code compatibility. The
checklist remains as the manual review record.

A production-build, test-mode preview was used for the owner's review on the
VM's loopback test port with a disposable database and the configured public
HTTPS test origin. The local `/health/ready` and the public route were verified;
the preview was stopped after the merge and cleanup. The preview address
is shared in the handoff message rather than committed here. The preview
auto-signs in a test user.

Manual checklist:

1. Open the Library and Sudoku menu. Confirm the menu, Quick Play controls,
   pack links, History, Leaderboards, How to play and the platform-owned Game
   settings destination still work, and the game theme is applied to menu,
   settings, game page and runtime.
2. Confirm the gameplay header on both Sudoku and Sokoban shows the game name as
   the primary heading, Quick Play/difficulty/pack/level context underneath, and
   a right-aligned timer. Check there are no Sokoban Time/Eggs home cards and no
   empty stats area when Sudoku's timer is disabled. Check at 393×852 that the
   title is not clipped and the bottom Hint/Undo controls sit above the rounded
   cartridge edge.
3. Start Classic and Mini Quick Play. Confirm "Preparing puzzle…" resolves, no
   board preview appears, the board and controls load, and a second launch is
   not accompanied by a server Quick Play request. For Mini, confirm only Easy
   and Medium are offered; choose Classic/Hard then switch to Mini and confirm
   it resolves to a valid lower difficulty. Re-enter an old saved Mini/Hard
   selection and confirm it resolves rather than starting an invalid puzzle.
4. On both board sizes play with keyboard, mouse and touch: select cells,
   arrow-key navigation, digits, Backspace/Delete, long-press held digits,
   Notes, Auto notes, manual note deletion, Erase, Undo/Redo, Reset confirmation,
   Pause/Resume and tab focus order. Confirm Reset keeps elapsed time and hint
   accounting. Confirm the six secondary controls are exactly
   Undo/Redo/Notes and Auto notes/Erase/Hint, with equal cells and Auto notes on
   one line. Verify Mini's 3×2 number pad and Standard's 5-top/4-bottom centered
   number pad.
5. Play the simplified hint panel and Hint-button states. With no hint, press
   Hint: confirm a new hint opens in the existing header area, keeps the board
   and controls stationary, and shows one container with a compact title row,
   dedicated close, explanation and bottom previous/next arrows with centred
   dots. Check there is no carousel, neighbouring-card preview, padlock,
   resistance/bounce, drag handle, used counter or numeric countdown. Confirm the
   title-row close never overlaps the explanation, the arrows have no separate
   backgrounds/borders, and an arrow with no corresponding stage is hidden
   without shifting the dots or the other arrow. Swipe left/right and use the
   previous/forward controls: revealed stages are freely revisitable and
   unrevealed stages never expose content; only the forward control unlocks a
   new stage when the cooldown permits. Confirm keyboard left/right revisit only,
   focus/close/Escape, reduced motion, reader mode, 200% text and short
   viewports. While the panel is open, press Hint: it always glows the panel,
   never shakes and never advances. Close the panel while a cooldown is running:
   the Hint button shows the gradual bottom fill, no number, and keeps its
   dimensions. Reopen the dismissed unresolved hint during cooldown; after the
   final stage or after resolution, confirm the closed-button fill and the
   no-hint shake behavior. Revisit earlier stages and confirm board highlighting
   follows the viewed stage; perform the suggested move and confirm the hint
   resolves while the cooldown continues and pause time is not consumed.
   For persistence, unlock two stages, navigate back to the first, close Aviarium
   completely and reopen the same attempt (including offline). Confirm the open
   panel, viewed stage and both unlocked stages return, the first location stage
   is immediately revisitable, the cooldown is not reset, and no extra hint is
   charged. Dismiss the panel, close and reopen again: the panel stays dismissed
   and pressing Hint reopens the existing unresolved hint at its viewed stage
   with all unlocked stages available. Check the third stage remains subject to
   any remaining cooldown. Confirm that a historical save without hint state
   restores no invented hint.
6. Open Share. Confirm the full-viewport backdrop dims and covers the gameplay
   top bar, header, board and controls; the top bar cannot be clicked; focus is
   in the Share dialog and Tab stays inside it; Escape/Close closes the dialog,
   restores focus to the game and resumes play. Copy the code and open Play a
   seed. Paste it and confirm preparation is automatic, the old Load seed/board
   settings/options/board preview are absent, puzzle information appears, and
   Start stays unavailable until preparation succeeds. Try an invalid code,
   wrong-game code, unsupported version and invalid options. Confirm preparation
   failure is bounded and retryable, the same normalized code prepares again,
   and no attempt exists before Start. Confirm the receiver's Game settings, not
   the options in the shared code, govern the new attempt.
7. Solve a Quick Play in test mode with Auto Solve. Confirm the board and
   gameplay controls retain their positions and dimensions and every disabled
   control is inactive while the result sheet is open. Confirm the result sheet,
   Hints used metric/annotation, New game, Back to menu and Leaderboard. Check
   the leaderboard row and an old historical result without presentation facts.
8. Open Sudoku → Packs → Budgies → Follow the trail → Garden Perch. Complete the
   stop, confirm the next stop unlocks, the chapter standings and replay button
   work, and the pack level resumes from Continue.
9. Open How to play and try all three Sudoku examples (groups, first move,
   held digit), including reset and keyboard/touch interaction. Confirm the
   examples grow naturally with no nested scroll, including the Dutch
   held-number example, while the main guide page scrolls.
10. Open Game settings, toggle each genuine Sudoku setting, reload and confirm
    persistence; start a new Quick Play and a Play Seed and confirm the current
    setting is captured, while an existing attempt keeps its original settings.
    Confirm Quick Play no longer shows gameplay switches and Sokoban has no
    invented Game settings destination. Repeat with reader mode, dark mode and Dutch. Check the phone portrait,
    phone landscape, tablet, desktop and ultrawide layouts, 200% text and
    reduced motion.
11. Open a finished Daily Challenge from its preview (read-only), use Replay,
    and confirm the back label, replay notice and challenge rules.
12. Reload while offline after the package is cached. Confirm Quick Play, seed
    review, a saved attempt and the pack level open from the cached package;
    confirm Pause/Resume and Share still behave.
13. Confirm Sokoban still starts, pauses, resets, shares, completes and uses its
    own pack-free runtime surface. On completion, confirm its board and controls
    remain in place and inactive while the result sheet is open.
14. In both Sudoku and Sokoban game menus, click Back across its complete hit
    area, including where the mascot/title visually overlaps it. Confirm
    navigation wins, and confirm the Back button remains keyboard accessible.

## Remaining work

- Phase 4 is approved and merged. The simplified single hint panel and game-owned hint
  persistence are the approved behavior; no further Phase 4 hint or
  platform–game contract change is proposed.
- Phases 5–8 migrate the other four games. Phase 9 completes the final legacy
  cleanup and enforcement. Neither was started.
- BOOX per-device expectations remain deferred by the owner. Phase 4 approval
  resolved the owner's preview gate; automated checks remain desktop Chromium
  and no real-device Phase 4 pass is claimed.
- `npm run test:browser`, `npm run architecture:check`, `npm run cartridges:check`,
  `npm run typecheck`, `npm test` and `npm run build` pass. The detailed record
  is in [the Phase 4 verification](cartridge-phase-4-verification.md).
