# Cartridge migration Phase 5 report

Status: **approved by the product owner and merged into `main` through PR
#110.** The body below is the pre-approval implementation record; references to
the branch awaiting approval describe that earlier state. Phase 6 was
subsequently authorized and is being implemented locally. The implementation
was delivered on branch `agent/cartridge-phase5`,
based on `main` at `dd2bede` (after PR #109). Phases 1–4 are complete, approved
and merged (Phase 4 through PR #108). The product owner authorized the Phase 5
Nonograms migration on 2026-12-23 and, after being told that authorization did
not approve contract changes, separately approved two optional manifest
extensions on 2026-12-23; that approval applies **exclusively** to those two
extensions (beta declarations and conditional Quick Play field visibility),
recorded in
[the beta and conditional Quick Play decision record](cartridge-contract-proposal-beta-and-conditional-quick-play.md).
No other platform–game contract change was approved or made. The Phase 5
migration itself awaits product-owner preview, review and approval. Focused
automated results, the full browser suite (passed on the final build), package
details, preview probes and the known verification gaps are recorded in
[the Phase 5 verification record](cartridge-phase-5-verification.md).

## Authorization and baseline

- The required documents were read before implementation: `AGENTS.md`, the
  migration specification, the cartridge contract, the deferred-work record,
  the new-game rules, the testing guide, the Nonograms game document, the
  architecture document and the Phase 4 report and verification record. The
  analyst inventory (`.tmp/phase5-inventory.md`, untracked) recorded the legacy
  behaviour and architecture gaps; the implementation plan was
  `.tmp/phase5-plan.md`.
- Phase 5 uses the approved v2 contract: runtime modes, the `prepared`
  seed-review handoff, manifest presentation facts, `GameDefinition.presentation`
  hooks, standard controls, the shared gameplay header/page shell and the shared
  strategic hint trigger/panel. The two approved manifest extensions are the only
  contract changes in this round; manifest schema version 2, runtime contract
  version 2, package format version 1, Nonograms' package version 2 (prepared-
  level handoff), save formats 1/2, ruleset 1, seed descriptors and the
  executable game contract are unchanged.
- The browser no longer imports Nonograms' game definition or legacy player.
  `apps/server/src/cartridge-adapters.ts` and
  `apps/server/src/nonogram-boards.ts` remain the only platform imports of the
  Nonograms package, matching Sokoban and Sudoku.
- The 2026-12-23 phase authorization did not authorize contract changes. The
  two extensions were presented separately and approved with the explicit
  understanding that the approval applies exclusively to beta declarations
  (`choices[].beta`, `betaPacks`) and conditional field visibility
  (`fields[].requires`). No generator migration, hint-accounting change,
  presentation-fact grammar change, service-worker contract field or other
  contract change was approved. Each known gap was handled by an approved
  extension, existing data/contract capability or platform-internal change; the
  architecture-gap record below states what was not changed.

## What Phase 5 delivered

### Isolated runtime and lifecycle

- Nonograms now runs in `packages/nonograms/runtime/` as a self-contained package
  with a main module, the declared `nonogram-quick-play` Blob worker, bundled
  game/runtime styles and package version 2. The package declares `gameplay`,
  `review`, `seed-review` and `guide-demo` modes.
- The runtime renders the shared `GameplayHeader` and `cds-gameplay-page` shell.
  The header shows `Nonograms` as the primary heading and context such as
  `Quick Play · Medium · 10 × 10`, `Sulphur-crested Cockatoos · Cockatoo Egg ·
  5 × 5`, or `Painted Aviary · Blue Egg · 5 × 5 · 3 colors`; the timer appears
  only when the timer rule/preference permits (hidden in reader mode unless a
  pack's `timeTrial` rule forces it). There are no statistics cards or progress
  line. Pack art remains the backdrop.
- The runtime owns the board, clues, marks, Color palette, clue conflict/
  fulfilled feedback, pointer stroke, keyboard input (`arrows`, Space, X,
  Delete/Backspace, `1`–`8`, `R`, `P`, Escape), Undo, Fill/Mark blank/Erase
  toggles, and the guide demo. It uses shared `cds-button` variants and
  `aria-pressed` toggles; the board and palette remain game-owned.
- The platform owns the top bar, Pause/Resume presentation, Reset confirmation,
  Share/Auto Solve visibility, dialogs, the result sheet and navigation. Pause
  hides the attempt behind the platform pause dialog and stops the active clock
  and hint cooldown; Resume continues the same attempt and remaining cooldown. Reset
  clears marks/undo and drops the unresolved hint while keeping the attempt,
  elapsed time, `hintsUsed`, cooldown (including paused cooldown) and pack
  fields. Auto Solve is test-only. Completion checkpoints and reports once; the
  board and controls remain rendered in place with real disabled semantics while
  the platform result sheet is open. The platform does not inspect cartridge DOM.
- The `goal` guide demo runs in isolated `guide-demo` mode with the real board
  and stroke helper, shared button variants and no fixed height or nested scroll;
  the host auto-sizes the frame. Written guide content remains manifest/locale
  data and renders offline without starting the runtime.

### Shared strategic hints and Nonogram accounting

- Nonograms adopts the shared `StrategicHintTrigger` and single compact
  header-slot `StrategicHintPanel` from `packages/cartridge-design-system`: the
  panel temporarily replaces the header/timer, never moves/resizes/covers the
  board or controls, and scrolls internally on short, reader or enlarged-text
  viewports. Close and Escape dismiss only the panel.
- The three stages and content are preserved: named technique and explanation;
  `The forced squares`; `The deduction` with the exact fill/blank/color
  instruction; the player marks the named square themselves (no Apply/solve button).
  Conflict (`Resolve the conflict`) and no-hint (`No hint available`) messages
  remain; they are ephemeral, not persisted and neither charge usage nor start a
  cooldown, and while open they stay unchanged under moves until closed.
- **Hint accounting stays Nonogram-owned and unchanged:** `hintsUsed` increments
  once per newly requested hint, not once per revealed stage. A fully revealed
  hint still counts as one use. This intentionally differs from Sudoku's
  per-stage accounting and is a game-owned policy, not a shared-panel rule.
- Each newly revealed stage starts its own **eight-second** cooldown
  (`hintStageCooldownMs = [8000, 8000, 8000]`, selected through
  `hintCooldownForStage`). The cooldown is pause-aware: Pause freezes it,
  Resume continues the same remaining time, and the remaining time survives
  reloads and close/reopen through the attempt save.
- The original hint's identity, revealed/viewed stages, open/dismissed panel,
  usage and remaining cooldown persist in the game-owned attempt save. Restore
  preserves that original state (validating structure, palette and geometry, not
  current relevance) regardless of later board changes; relevance is evaluated
  only when the player presses Hint again. A completed run or structurally
  incompatible state restores no hint. Historical saves without hint state
  restore no hint and never invent one.
- While a hint is open, player moves — correct, incorrect, unrelated, notes or
  undo/redo — never close, replace or change it: the original deduction, stage,
  content, highlights and cooldown stay exactly as revealed. Pressing Hint while
  open only highlights the existing panel. Closing the hint stores the original
  deduction and progression without evaluating it, charging a hint or adding
  correctness feedback. On the next Hint press the game evaluates it against the
  current board: still relevant (including partially applied) reopens it
  immediately at the previous stage for free; fully applied or no longer
  relevant clears it and requests a new hint, respecting any remaining cooldown.
- Reset and puzzle completion (including Auto Solve) clear the hint; normal
  completion keeps its normal result flow. Conflict and no-hint messages are not
  deductions: they are not persisted, charged or cooled down, but while open
  they too stay unchanged under moves until closed. This replaces the earlier
  migration behavior (which closed on forced-cell marks) and the interim
  keep-open rule (which also cleared invalid advice while open) with the
  owner-approved shared requirement.
- Game-owned copy moved out of `apps/web/src/messages.ts`: technique titles,
  explanations, stage/conflict/no-hint bodies, line naming (`row {line}` /
  `column {line}`), Color names, demo copy and hint controls now live in
  `packages/nonograms/locales/`. The guide's hint paragraph was minimally
  corrected to describe the shared panel's keep-open/evaluation behavior.
- Hints remain game-owned; the shared package gained no Nonogram solving logic,
  copy or policy. Pack `hints: false` hides the trigger and the `Hints used`
  metric; `hideClueConflicts` and `timeTrial` pack rules continue to apply.

### Saves, historical levels and compatibility

- Nonograms' save formats 1 (Classic marks) and 2 (Color marks), ruleset 1, level
  IDs, revisions, generator versions and pack revision fields are unchanged.
  Historical saves without newer fields still load.
- The game-owned save schema adds two optional fields:
  `hintCooldownPausedAt` and `hintState` (unresolved deduction + stage +
  revealed + open). Historical saves omit them and restore no hint. Completed
  runs are not resumable. Reset preserves attempt identity, elapsed time,
  `hintsUsed`, cooldown/paused cooldown and pack fields, clears board/undo and
  drops `hintState`.
- Newly generated v2 Classic levels use the localized `Classic` title; frozen
  v1 Classic levels keep `Random puzzle`; v1 Color levels use `Color`; built-in
  and historical stored titles remain as stored. Shared Continue/History
  therefore shows the stored title: historical generated Classic levels still
  read `Random puzzle` until regenerated, while new v2 Classic levels read
  `Classic`. The seed-derived ID, ruleset, grading and generator version do not
  change.
- Level presentation facts are `gridSize` (a text token such as `5x5`) and, for
  Color, `colors` (palette count). The presentation-fact grammar disallows
  spaces and `×`, so `Grid size` renders `5x5` rather than the legacy `5 × 5`;
  pack trails and History show `Grid size: 5x5` (and `Colors: N`) instead of the
  legacy `5 × 5 · N colors` detail. Locally prepared runtime levels attach the
  same facts through the existing `GameLevel.presentation` field, so offline
  History matches server-materialized levels; the server remains authoritative
  for persisted records.
- No completion facts were added: legacy Nonograms had no leaderboard hint
  annotation, and `Hints used` remains a runtime-supplied result-sheet metric.
  Historical rows without facts keep their stored shape.
- Nonograms retains its historical favorite key through the generated metadata,
  so Library favorites survive the legacy adapter removal. Continue, History,
  pack progress, leaderboards, Daily Challenges and the result sheet continue to
  use the generic platform surfaces.
- The legacy single JSON Quick Play selection key (`aviarium:nonograms-options:*`)
  is not migrated; selections start from the manifest defaults and are stored
  per field by the platform. Existing Color saves, Painted Aviary levels and
  leaderboard rows are not rewritten.

### Packs and progression

- Sulphur-crested Cockatoos (Classic campaign) and Painted Aviary (six Color
  levels) remain built-in packs with unchanged content, revisions, chapter
  rules, cover/chapter art and logical-deduction verification. Pack playback,
  chapter unlock, progression, exact-level leaderboards and standings continue
  to work through the generic runtime pack surfaces.
- Pack levels are server-materialized and cached with the pack, so shared pack
  surfaces and offline playback do not execute a game definition. Pack
  presentation resolves built-in pack/chapter/level copy from Nonograms' game
  locales and rules from platform vocabulary; pack trail/History show the
  declared `gridSize`/`colors` facts.
- Painted Aviary is beta content: its pack listing and route are gated by the
  existing **Show beta games** preference through the new `betaPacks` manifest
  declaration (replacing the browser-only `WebGame.packIsBeta` hook). Pack
  levels and saves already held remain as before.
- Pack rules override player settings as before: `hints: false` hides hints and
  the result metric, `hideClueConflicts` suppresses clue-conflict feedback,
  `timeTrial` forces the timer, and `inOrder` remains a pack/challenge rule.

### Seeds, Share and Play Seed

- Quick Play and seed review generate in the package's declared
  `nonogram-quick-play` worker, online and offline, using the same deterministic
  generator as the server. The browser does not call the server Quick Play
  endpoint for a runtime launch. No board preview is rendered in seed review.
- The `AVS1.` share payload format is unchanged: only generated levels with a
  seed are shareable; v1 boards carry `{ size, difficulty, variation }`, v2
  boards carry `{ difficulty }`, and `options` carry the current effective
  `{ nonogramHints, nonogramTimer }` booleans. The platform displays and copies
  the code; Share is unavailable for non-generated/unseeded levels.
- Play Seed accepts historical v1 (Classic and Color) and v2 (Classic) codes,
  rejects malformed codes, wrong-game codes, unsupported versions and invalid
  board fields, and prepares through the existing `prepared` handoff. There is
  no board/option editor; sender options are not adopted, and the receiver's
  current Game settings are captured when the attempt starts. Repeated input
  prepares again; no attempt exists before Start.
- Color seed codes remain accepted regardless of the beta preference, matching
  their existing availability. Historical fixed v1/v2 codes regenerate the same
  boards, IDs and stored titles/difficulty presentation as before.
- The raw Quick Play path keeps v1 for Color (with size) and for explicit
  version 1; Classic raw Quick Play/replay uses v2, ignores the legacy size
  field and defaults a missing difficulty to Medium. Unknown board keys are
  rejected.

### Beta availability and conditional Quick Play fields

- Two optional, data-only manifest extensions were approved on 2026-12-23 and
  implemented exactly as recorded:
  1. `options.quickPlay.fields[].choices[].beta` marks a beta Quick Play choice;
     `betaPacks: string[]` lists built-in beta packs in a stable game. Both use
     the existing **Show beta games** preference (and its test-environment
     default). The platform omits beta choices when it is off, resolves stale
     beta selections to valid non-beta choices, hides beta packs, persists no
     hidden choice and does not send hidden values to generation.
  2. `options.quickPlay.fields[].requires` reuses the approved per-choice
     `requires` shape at field level. A field is active only while its
     referenced fields are active and have the listed values; inactive fields
     and their choices are hidden and omitted from generation input, defaults
     for inactive fields are ignored, and defaults must be satisfiable with beta
     on and off. A multi-choice field filtered to a single offerable choice is
     hidden (so Variation is hidden when only Classic remains); a field with no
     offerable choice is hidden. Choices retain the existing per-choice
     filtering and nearest-valid-lower resolution.
- Nonograms' manifest declares `beta: true` on the Color variation,
  `betaPacks: ["nonograms-color-aviary"]`, field-level `requires: { variation:
  ["color"] }` on `size`, and the earlier `requires: { variation: ["classic"] }`
  on the Extreme and Genius difficulties. `manifest.beta` is absent, so
  Nonograms remains stable.
- Resulting behavior:
  - With beta off, Variation and Grid size are hidden; only Difficulty is
    offered; Classic remains available; Painted Aviary is not listed or
    route-accessible.
  - With beta on, Variation returns; selecting Color shows Grid size and offers
    Easy/Medium/Hard; selecting Classic hides Grid size; Classic generation
    ignores and never receives the size field.
  - A saved or stale Color selection resolves to a valid non-beta choice when
    beta is off, and its remembered value can return when beta is re-enabled;
    hidden choices are not persisted and never reach generation. Values of
    inactive/hidden fields never satisfy a dependency.
  - Switching from Classic with Extreme or Genius selected to Color resolves to
    Hard under the approved nearest-valid-lower rule (legacy resolved to
    Medium). The legacy `Color` path is unchanged otherwise.
  - Quick Play selected-by-value storage moves to the platform's per-field keys;
    the legacy single JSON key is not read.
  - Color seed codes remain accepted with beta off; existing Color saves and
    Painted Aviary saves remain playable; no per-board leaderboard filtering was
    added (Color leaderboard boards remain as before).
- Classic keeps the newer v2 generator (difficulty owns size); Color keeps the
  older v1 generator and separate size. The Color generator was **not**
  migrated to v2. The Color beta gap and Grid-size visibility gap were
  resolved by these two approved extensions, not by a game-id branch or a
  generator change.

### Platform surfaces, settings, accessibility and localization

- Hints and Show timer are declared in `options.playOptions` and edited in the
  platform-owned **Game settings** surface, stored in the `gameSettings`
  namespace with legacy flat-key fallback (`nonogramHints`, `nonogramTimer`).
  New attempts capture the receiver's current settings; existing attempts keep
  their captured values; pack/Challenge rules still override them. Quick Play no
  longer renders a gameplay Options section, and Play Seed no longer carries
  gameplay switches.
- Daily Challenge rules continue to merge into runtime preferences (Nonograms
  exposes the Classic difficulty group plus `nonogramHints`/`nonogramTimer`
  rules). Challenge review/replay uses the shared Back behavior.
- Reader mode, dark mode, reduced motion, 200% text and short/landscape
  viewports follow the shared `GameplayHeader`, page shell and hint panel
  behavior. Nonograms game CSS supplies its internal theme/reader/board/palette
  visuals; the platform palette is generated from the manifest theme tokens.
- Game-owned copy moved to `packages/nonograms/locales/en.json` and `nl.json`
  (206 keys each): player/controls copy, Color names, clue/line naming,
  technique titles/explanations, hint stage/conflict/no-hint bodies, demo copy,
  and all built-in pack/chapter/level text. Shared platform labels remain
  platform-owned; `Colors` is game-owned and `Grid size` is platform-owned.
- `Color` was added to the shared standard platform vocabulary
  (`packages/cartridge-design-system/src/labels.ts`) because leaderboards and
  shared surfaces render Color Nonograms; the runtime/leaderboard badge uses the
  platform label instead of duplicating it in game locales. The `Classic` label
  already existed. `row {line}`/`column {line}` remain game copy because the
  shared panel does not own line naming.
- Frozen v1 `Random puzzle` titles remain raw stored titles; they are not
  localized, matching legacy behavior. Historical Dutch titles remain as stored.

### Service worker, offline and legacy download migration

- The production service worker installs and caches the packaged Nonograms
  generation like Sokoban and Sudoku; cached Quick Play, seed review, pack
  playback, save resume and queued sync work offline.
- Because Nonograms previously downloaded its legacy browser assets into the
  separate `aviarium-game-nonograms` cache, the service worker now migrates a
  legacy cache for any migrated packaged game on an online check: it stores the
  packaged generation first, removes the old legacy cache only after success,
  and leaves saves in IndexedDB untouched. An offline or interrupted attempt
  keeps the old cache for the next check. Removal/expiry also cleans the legacy
  cache. This is platform service-worker behaviour, not a cartridge contract
  field.
- Previously cached runtime packages remain playable; no forced download is
  required for shared styling. The old Nonograms legacy browser chunks are no
  longer requested.

### Legacy removal and enforcement

- Removed `apps/web/src/Nonograms.tsx`, `NonogramGuide.tsx`,
  `NonogramHintDrawer.tsx`, `nonograms-web.tsx`, `nonogram-color.ts`,
  `nonogram-quick-worker.ts`, `nonogram-stroke.ts`, `nonograms.css`,
  `nonogram-seed.test.ts`, the Nonogram platform CSS blocks, the Nonogram-owned
  platform messages, and the architecture exceptions/importers for the legacy
  Nonograms browser UI. `apps/web/src/registry.ts` and
  `apps/web/src/cartridge-definitions.ts` no longer reference Nonograms.
- `packages/cartridge-sdk/src/architecture-config.ts` now classifies
  `packages/nonograms/runtime/` as game runtime UI, lists the runtime CSS as game
  CSS and leaves only the server adapter and `nonogram-boards.ts` as allowed
  importers. `repository.test.ts` freezes the empty legacy UI list, maps the
  runtime guide demo source and checks the generated registry/theme data.
- The generated registration and platform theme CSS reflect the refreshed
  manifests via `npm run cartridges:generate`; the generated game metadata is
  unchanged because the executable game definition did not change. No generated
  file was hand-edited.
- Server-side Nonogram generation content/IDs, pack verification, board
  migration, leaderboard interpretation, challenges and save validation are
  unchanged. The new v2 Classic `Classic` title comes from the shared generator,
  so runtime-prepared and server-regenerated v2 levels match.

### Shared design-system and platform changes (scope and rationale)

These are platform-general changes required by the migration; none adds a
game-id exception:

| Change | Why it exists | Contract impact |
| --- | --- | --- |
| Manifest `betaPacks` and `choices[].beta` | Preserve beta Color quick-play choice and Painted Aviary pack inside stable Nonograms without a browser hook | Approved optional manifest extension (2026-12-23) |
| Field-level `fields[].requires` and Quick Play resolver/filter changes in `cartridge-sdk` + `GameQuickPlay` | Hide Grid size for Classic and resolve stale/hidden selections; one offerable choice hides the field | Approved optional manifest extension (2026-12-23); the existing per-choice `requires` semantics are preserved |
| `WebGame.packIsBeta` removed; `WebGame.betaPacks` populated from the manifest | Replaces the browser-only Nonogram beta-pack hook with data | No runtime/package contract change |
| Service-worker legacy-cache migration (`legacyPackagedCaches`/`migrateLegacyPackage` in `sw.txt`) | Existing legacy Nonogram downloads move to the packaged cache; old cache cleaned only after success | Platform service-worker behaviour; no contract field |
| `Color` added to `standardPlatformLabelKeys` | Shared leaderboard/badge surfaces render Color Nonograms with the platform vocabulary rather than duplicating it in game copy | Platform label vocabulary/presentation change; not one of the two approved manifest extensions |
| Forgiving `:is()` theme selector lists (`scripts/generate-cartridges.ts`) | Older Firefox/WebKit engines that do not support `:has()` would invalidate the entire generated theme rule because `:has()` was in the selector list. `:is()` ignores only the unsupported app-shell selector, so the game surface still receives its palette and the menu is not left on default colours. Generic generator compatibility fix; no contract change. |
| Preference-sync deep comparison (`apps/web/src/preference-sync.ts`, used by `storage.ts sendPreferences`) | Toggling the new Game settings exposed a pre-existing platform bug: `pending.gameSettings` is a nested object, and after IndexedDB structured-cloned it, reference equality never cleared the pending value. The client resent the same PATCH indefinitely and `sync()` never resolved, holding the result leaderboard on "Posting your result…" and blocking offline sync. Clearing sent values by value fixes Game settings for Nonograms and every other game. | Platform bug fix; no contract change |
| Nonograms runtime package, locales and generated registry/theme output | Standard Phase 5 migration work | No change to manifest schema version, runtime protocol, package format or executable game contract |

The shared hint component itself is unchanged in structure and ownership; the
Nonograms runtime configures it with game-owned copy, stages, accounting,
cooldown durations and persistence. The shared header/page/control shells were
introduced in Phase 4 and reused here.

## Architecture-gap record

The inventory's gaps and how Phase 5 resolved them:

- **G1 — Color/Painted Aviary beta inside stable Nonograms.** Blocked because
  the manifest had only per-game `beta`. Resolved by the approved optional beta
  declarations (`choices[].beta`, `betaPacks`), implemented generically and used
  by Nonograms. Not changed: Nonograms' stable status, GameDefinition metadata,
  Color leaderboard visibility (no per-board beta filter was added), existing
  saves and shared seed codes.
- **G2 — Conditional Grid size field.** Blocked because per-choice `requires`
  cannot hide a field or make its default conditional. Resolved by the approved
  field-level `requires` extension, reusing the declaration shape. The platform
  also hides empty and single-offerable-choice fields generically. Not changed:
  the Classic v2/Color v1 generator split, difficulty-owned Classic size, or the
  Color generator. No separate condition vocabulary or game-id branch exists.
- **G3 — `gridSize` token cannot contain `×` or spaces.** No contract change was
  approved. The game uses the valid `5x5` token with the platform `Grid size`
  label; the token grammar and fact renderer stay unchanged. This is recorded as
  an intentional presentation difference from legacy `5 × 5`.
- **G4 — Hint accounting contradiction.** No contract change was needed because
  accounting is game-owned. Nonograms preserves one `hintsUsed` per requested
  hint; architecture section 3.15 and the Nonograms docs now state that the
  per-stage accounting direction is Sudoku's policy and Nonogram accounting is
  game-owned. Sudoku's accounting and the shared panel were not changed.
- **G5 — Legacy Nonogram offline download migration.** Resolved by a
  platform-general service-worker migration, approved as part of the migration's
  platform work rather than as a contract change. No manifest/runtime field was
  added. The old cache is removed only after the packaged generation is stored;
  an offline upgrade defers migration to the next online check.
- **G6 — Offline Quick Play presentation facts.** Resolved without a contract
  change: the runtime attaches existing `GameLevel.presentation` facts to
  locally prepared levels; the platform already caches that field. Server
  materialization remains authoritative.
- **G7 — Shared vocabulary/labels.** `Color` was added to the platform label
  vocabulary because leaderboards use it; `Grid size` and `Colors` keep their
  platform/game ownership split; `row {line}`/`column {line}` remain game copy;
  frozen `Random puzzle` remains stored/raw. No game string duplicates a
  standard platform label.
- **G8 — Compatibility/presentation divergences (reported for owner review).**
  Historical v1 Classic titles (`Random puzzle`) remain; saved Quick Play
  selections reset to manifest defaults; Classic→Color Extreme/Genius resolves to
  Hard rather than legacy Medium; the initial migration hint card closed on a
  forced-cell mark or apply, and the owner-approved 2026-12-24 interaction keeps
  every hint unchanged while open and evaluates it only on the next Hint press;
  completed controls use real disabled semantics; the hint trigger uses
  the shared non-numeric ring/fill and shake/reopen feedback; Reset confirmation
  uses the shared platform modal copy.
- **G9 — Nonogram leaderboard seed code.** Left unchanged; Nonograms'
  leaderboard result supplies no `seedCode`, so the generic leaderboard seed chip
  is not shown. Share remains available in play. Adding a seed chip/exact-board
  replay would be a separate product feature, not part of this migration.

**Explicitly not changed or approved:** no other manifest schema field, no
runtime protocol message, no package format or runtime contract version, no
presentation-fact grammar or format, no executable game contract change, no
game beta/stable status change, no leaderboard filtering/wipe, no generator
migration, and no hint-accounting change for Sudoku or Nonograms. `packageVersion`
2 for Nonograms is the existing prepared-level handoff package metadata.

## Compatibility and behavior notes

- The only contract changes are the two approved optional extensions. The
  runtime protocol, presentation fact schema, seed format, platform save envelope
  and executable game contract are unchanged.
- Old saves continue to load. New saves may include `hintCooldownPausedAt` and an
  optional `hintState`; saves without it keep loading and restore no invented
  hint. Historical format 1/2 saves remain valid and completed saves are still
  final.
- New v2 Classic levels use `Classic`; historical generated Classic levels
  stored with title `Random puzzle` show that stored title in shared
  Continue/History until regenerated. v1 Color uses `Color`; historical stored
  titles remain.
- `gridSize` renders as `5x5` (with the `Grid size` label) because presentation
  fact tokens disallow spaces/`×`; legacy showed `5 × 5`. Nonogram completion
  facts are not added, so leaderboard rows have no hint annotation; `Hints used`
  remains in the result sheet when hints are shown.
- Switching from Classic with Extreme/Genius selected to Color resolves to Hard
  under the approved nearest-valid-lower rule (legacy used Medium).
- Quick Play saved selections move from the legacy single JSON key to per-field
  platform storage and therefore start from the manifest defaults.
- With **Show beta games** off, Color and Painted Aviary are hidden from Quick
  Play and pack listings; Color seed codes remain accepted, saved Color attempts
  and held Painted Aviary progress remain as before, and Color leaderboard boards
  remain visible as before. Re-enabling beta restores the offered choices and
  packs.
- Previously downloaded runtime packages keep their older bundled UI and remain
  playable; no forced download is required for shared styling. The old legacy
  Nonograms browser cache is migrated on the next online check; if the app is
  upgraded and used offline before that check, the old legacy assets are ignored
  and the package installs when the app is online.
- A historical Nonogram save made with a legacy browser build keeps working
  through the runtime (same game, level/id/revision, ruleset and save schema).
- Other games are unaffected: Sokoban and Sudoku keep their runtime behavior,
  the 2026-12-22 Sudoku dependency extension and the legacy maps for 2048, Zip
  and Minesweeper remain, and no game's beta status changed.

## Post-preview fixes (2026-12-24)

The product owner's first preview pass reported two issues; both were
investigated and addressed on the branch before approval:

- **Firefox Quick Play preparation.** Chrome and Playwright Firefox 159 both
  prepared Quick Play normally, but the owner's Firefox saw the generic
  "The game could not prepare this puzzle." message. The preparation path had no
  recovery if a browser blocked or failed the sandboxed Blob worker. The runtime
  now falls back to the same deterministic generator on the main thread when the
  worker cannot start, errors or times out, and raises the failure only when both
  paths fail. Failure codes are logged to the console for future diagnosis. A
  worker-blocked browser regression was added to `tests/nonograms-smoke.mjs`; the
  fallback was also verified in Playwright Chrome and Firefox with `Worker`
  forced to throw, and normal Firefox/Chrome Quick Play and Play Seed still use
  the worker.
- **Menu/theme correction.** The migration generated the platform theme from the
  manifest palette, which set `--game-page` to the old cream `surface`; the
  legacy Nonogram menu instead used a blue-grey page (`#e5edf3` light /
  `#112534` dark), blue-tinted controls and softer borders, so the menu read as
  the wrong colour and harsher than Sudoku/Sokoban. The manifest palette now uses
  the legacy page colour as `surface`, the legacy blue tint (`#d8e6ef` /
  `#2b495e`) as `tint`, and a softer border; game-owned internal variables keep
  the runtime's cream board/paper and blue clue boxes. This preserves the
  approved contract (game page = manifest surface) without a contract change;
  the exact legacy two-tone card-on-page split cannot be expressed by the
  current single-surface token. The palette change was reviewed in Chrome and
  Firefox light/dark for the menu, packs, guide, settings and gameplay.
- **Library card background.** The library card image uses `--card-art` with a
  fallback to the game `tint`. The legacy Nonogram card-art gradient was lost
  with the removed browser CSS; because the palette's `tint` had been changed to
  cream, the Nonogram card image matched the card background and looked like it
  had no background in light mode (most obvious at 1–2 column widths). `tint`
  is restored to the legacy blue on light and dark, so the Nonogram card image
  again has a distinct blue backdrop in the library at every column count, like
  Sudoku/Sokoban. The menu fields and active states follow the same blue tint;
  the cream board remains game-owned.
- **Hint panel boundary.** While checking the theme, the Nonogram hint panel was
  found to be constrained by the desktop controls container top instead of the
  board top, collapsing it further than the shared panel intended. The boundary
  now uses the board top, and the following bottom-alignment change gives the
  panel the maximum header space. At very short desktop heights the shared panel
  body is still limited and scrolls internally; that pre-existing shared-panel
  constraint also affects Sudoku and is recorded as a known gap rather than
  redesigned here.
- **Older-browser theme parsing.** Generated theme rules now use a forgiving
  `:is()` selector list, so an older Firefox/WebKit without `:has()` ignores only
  the app-shell selector instead of invalidating the whole theme rule. This is a
  generic generator compatibility fix; it applies to all runtime games and does
  not change the contract or current-browser rendering. Together with the worker
  fallback, it covers the likely older-Firefox combination behind the owner's
  "Firefox only" report; the exact version that failed was not captured.
- **More room for hints (bottom alignment default).** The owner asked for the
  board/content to sit as low as Sudoku's so multi-tiered/phased hints have more
  space. Sudoku already bottom-aligned its board and controls; Nonograms was
  vertically centring them. Nonograms now bottom-aligns both like Sudoku. At
  1440×945 the shared hint panel grows from the collapsed header-only layout to
  a full explanation plus navigation; at 1280×900 it grows from 106 px to 138 px
  (and from 71 px before the boundary fix), and mobile portrait also gains space
  above the board. Bottom alignment is now documented as the default for games
  with multi-tiered/phased strategic hints in `AGENTS.md`,
  `docs/cartridge-architecture.md`, `docs/new-game-rules.md`, the design-system
  README and the Nonograms game doc. This is game-owned layout plus project
  guidance, not a platform–game contract change.
- **Hints never apply the move (owner instruction 2026-12-24).** The owner asked
  to remove the **Apply deduction** button and document that hints must never
  give the player a button to solve; the player figures it out and makes the
  move. The Nonogram Apply action is removed; Sudoku's existing elimination
  Apply action is removed under the same rule; the shared `StrategicHintPanel`
  no longer has an action API, CSS or standard `Apply deduction` label. The
  hint still shows the target and highlights it; marking the named square (or
  excluding the candidate in Sudoku) applies the move, while the hint remains
  open until closed and is evaluated at the next Hint press. This is a
  presentation-contract change explicitly instructed by the owner on
  2026-12-24, not one of the 2026-12-23 manifest extensions; the contract text
  and current game/design docs now state the rule.
- **Shared strategic hint interaction (owner-approved change, 2026-12-24).**
  After the interim keep-open-on-apply rule, the owner approved the final shared
  behaviour for Nonograms, Sudoku and future multi-tiered hint games: while a
  hint is open, player moves — correct, incorrect, unrelated, notes or
  undo/redo — never close, replace or change it; the original deduction, stage,
  content, highlights and cooldown are preserved, and pressing Hint only
  highlights the existing panel. Close/Escape stores the original deduction and
  progression without evaluating, charging or giving correctness feedback. On
  the next Hint press each game evaluates the previous deduction against the
  current board: still relevant (including partially applied) reopens it
  immediately at the previous stage without charge or cooldown reset; fully
  applied or no longer relevant clears it and requests a new hint, respecting
  any remaining cooldown. Reset and puzzle completion (including Auto Solve)
  clear the hint. Conflict/no-hint/unsolvable messages remain non-persisted,
  uncharged and cooldown-free, but while open they also stay unchanged under
  moves until closed. Nonograms' `hintProgress` and Sudoku's `hintStepProgress`
  classify pending/resolved/invalid only at evaluation; no universal
  hint-resolution engine, new save field, manifest change or runtime protocol
  change was added. `hintState` fields are unchanged and restore preserves the
  original hint regardless of later board changes. The requirement is
  documented in `AGENTS.md`, `docs/cartridge-contract.md`,
  architecture/new-game/design-system/game docs and `docs/testing.md`.
- **Library card background.** The Nonogram card image in the Library uses the
  platform card background and the game `tint`. The migration had left `tint` as
  the old cream, which matched the card and made Nonogram look background-less
  in light mode at 1–2 columns. The legacy blue tint is restored, so the card
  image has a blue backdrop at every column count in light and dark, and the
  menu controls use the same legacy blue tint.

The fixes were committed in follow-up commits after the first Phase 5 commit;
the preview record and verification results below reflect the final build
(build16) and full browser suite run.

## Contract review (2026-12-24)

Audit of the branch against the platform–game contract:

- **2026-12-23 owner approvals (manifest schema only):** optional
  `options.quickPlay.fields[].choices[].beta`, manifest `betaPacks`, and
  field-level `options.quickPlay.fields[].requires`, exactly as recorded in
  [the decision record](cartridge-contract-proposal-beta-and-conditional-quick-play.md).
  Manifest schema stays version 2; runtime protocol stays version 2; package
  format stays version 1; the executable `GameDefinition` contract is unchanged.
  Nonograms `packageVersion: 2` is package metadata for the existing
  prepared-level handoff, not a protocol change. Nonogram save/seed fields
  (`hintState`, `hintCooldownPausedAt`, generator versions, titles) are
  game-owned data, not platform contract.
- **2026-12-24 owner instructions (presentation contract):** first, the
  optional final hint action is removed from the shared panel and the contract;
  hints never apply or solve for the player. Second, after an interim
  keep-open-on-apply rule, the owner approved the final shared strategic hint
  interaction for Nonograms, Sudoku and future multi-tiered hint games: while a
  hint is open, player moves (correct, incorrect, unrelated, notes or
  undo/redo) never close, replace or change it, and never start or reset its
  cooldown; pressing Hint while open only highlights the panel. Close/Escape
  stores the original deduction and progression without evaluating it, charging
  a hint or adding correctness feedback. On the next Hint press the game
  evaluates the previous deduction against the current board: still relevant
  (including partially applied) reopens it immediately at the previous stage for
  free; fully applied or no longer relevant clears it and requests a new hint,
  respecting any remaining cooldown. Reset and puzzle completion clear the hint.
  These are contract changes explicitly instructed/approved by the owner in
  preview turns; they are recorded in
  [cartridge-contract.md](cartridge-contract.md) and current design/game docs.
  The interaction applies to Sudoku placements/note eliminations and keeps hint
  validity/resolution game-owned. No save schema, manifest field, runtime
  protocol or package format changed; `hintState` keeps its existing fields and
  relevance is evaluated only at the next Hint press.
- **Additive platform/design-system changes, not manifest/runtime/package
  contract changes:** the `Color` standard platform label was added to
  `standardPlatformLabelKeys` and platform vocabulary (the English/Dutch
  platform message already existed); service-worker legacy-cache migration;
  the preference-sync fix; the `:is()` generated-theme selector compatibility
  fix; Nonogram palette values, runtime internal paper/clue variables and
  bottom-aligned layout guidance. None adds a manifest field, runtime message,
  package format change or executable game hook.
- **`Color` standard label:** the owner confirmed on 2026-12-24 that adding
  `Color` to the standard platform vocabulary is acceptable and no rework is
  required. It remains an additive platform vocabulary entry (English/Dutch
  platform messages already existed) and leaves existing games unchanged.
- **No other contract change was found.** The contract text was updated for the
  approved extensions, the owner-instructed hint interaction/removal and the
  accepted platform vocabulary; historical Phase 4 records are left as
  historical records.

## Owner review notes

Items for product-owner confirmation during preview:

- The two 2026-12-23 manifest extensions were implemented as approved and only
  as approved. The additional contract changes are the 2026-12-24 owner
  instructions: remove the hint Apply/solve action, and the owner-approved
  shared strategic hint interaction (frozen open hint under all moves, explicit
  close, evaluation on the next Hint press, reopen still-relevant deductions,
  replace fully applied/no-longer-relevant ones respecting cooldown, reset and
  completion clear). The contract audit above lists the additive platform
  changes; `Color` in the standard platform vocabulary was accepted by the owner
  on 2026-12-24.
- Color beta boundary: Color Quick Play and Painted Aviary are hidden when
  **Show beta games** is off; Nonograms remains stable; Color seed codes, held
  saves/pack progress and Color leaderboard boards are not gated by the beta
  preference.
- Hint accounting: Nonograms keeps one `hintsUsed` per newly requested hint
  (not per stage), while each revealed stage has its own eight-second cooldown.
- Hint interaction (owner-approved, 2026-12-24): while open, a hint never
  changes or closes under correct, incorrect or unrelated moves/undo, adds no
  correctness feedback and never restarts its cooldown; pressing Hint only
  highlights it. Closing stores the original deduction and progression without
  evaluation or charge; the next Hint press reopens still-relevant or partially
  applied advice for free, or clears and replaces fully applied/no-longer-
  relevant advice respecting the remaining cooldown. Reset and completion clear
  the hint. The same rule applies to Sudoku placements and note eliminations.
  Focused smokes and unit tests cover both games; see manual checklist item 6.
- `Color` in standard platform vocabulary was accepted by the owner on
  2026-12-24; no rework was required.
- Game settings toggles now persist with one preference PATCH per change and no
  pending loop. This was a pre-existing platform sync bug exposed when the
  nonograms smoke toggled the newly surfaced Game settings; it is fixed in shared
  storage code (`preference-sync.ts`) with unit coverage and a browser check, and
  benefits Sudoku/Sokoban settings too.
- The `5x5` presentation token and `Grid size: 5x5` / `Colors: N` rendering
  replace the legacy `5 × 5` / `N colors` detail.
- Historical `Random puzzle` titles remain; new v2 Classic levels use `Classic`.
- Classic→Color selection with Extreme/Genius resolves to Hard; saved Quick
  Play selections start from manifest defaults after the storage change.
- Legacy Nonogram downloads migrate on the next online check; offline immediate
  use of a just-upgraded install waits for that check.
- No completion hint annotation is added for Nonograms; the result-sheet
  `Hints used` metric remains informational and ranking-neutral.
- Hints never offer an Apply/solve button: Nonogram and Sudoku hints name and
  highlight the target, and the player marks the square or eliminates the
  candidate themselves. The former Apply deduction button and shared action API
  were removed by owner instruction on 2026-12-24.
- The Nonogram Library card has a blue tinted backdrop again at every column
  count in light/dark mode, and menu controls use the legacy blue tint; the
  runtime board keeps its cream paper.
- Firefox/restricted-browser Quick Play now falls back to main-thread
  generation if the Blob worker is blocked. If a failure persists, the browser
  console logs the preparation error code; please include it in the report.
- The menu now uses the legacy blue-grey page with blue-tinted controls and a
  softer border. Because the approved contract maps the game page to the
  manifest `surface` token, the legacy cream cards on a blue page cannot be
  restored as two platform surfaces without a contract change; the runtime keeps
  cream paper and blue clues via game-owned variables. The library card image
  again has a visible blue backdrop in light and dark mode at all column counts.
- The board and controls are now bottom-aligned like Sudoku instead of
  vertically centred, giving the hint panel the maximum header space; bottom
  alignment is documented as the default for games with multi-tiered/phased
  hints. At 1440×945 the full hint explanation and navigation fit; at shorter
  desktop heights the shared panel scrolls internally.
- With **Show beta games** off, the Painted Aviary pack is not listed and a
  direct pack route does not open or play it; like the previous pack-beta hook,
  the route does not show a dedicated not-found message and can remain on its
  loading view until navigation. Recorded as a known limit, not changed here.
- Play Seed's prepared summary shows the platform-supplied title and difficulty
  (`Classic`/`Color` plus difficulty). Color's Grid size is part of the prepared
  board/level but is not a separate line in that summary, matching the shared
  Play Seed screen layout.
- The shared gameplay header uses the game name as the heading and contextual
  text as the subtitle. Generated Quick Play/Play Seed levels therefore show
  `Quick Play` with the difficulty, grid size and (for Color) color count, rather
  than using `Classic`/`Color` as the in-game heading; the variant name remains in
  Play Seed's prepared summary, Continue, History and Share codes, and Color is
  visible from the palette and color count.
- Browser verification of `No hint available`, conflict hints and the
  `hints:false`/`hideClueConflicts`/`timeTrial` pack rules uses test-only
  fixture packs inserted into the focused smoke's disposable database; no
  shipped board or pack content was changed for testability.
- No Phase 6 work has started. Approval of Phase 5 is required before pushing,
  opening a PR against `main`, merging or starting Phase 6.

## Preview and manual acceptance checklist

The Phase 5 preview is running from this worktree against the production build
and a disposable test database at the configured public HTTPS test origin (the
same relay pattern as Phases 2–4). **Preview status: running; the address is
shared in the handoff message and is not committed here. `/health/ready` returned
`{"status":"ok"}` locally and over the public route, `/cartridge-packages.json`
listed Nonograms generation `676369299f84ab9a`, and the preview serves the final
build16 web bundle (`index-D_fjYOID.js`). The frozen-open hint interaction also
rebuilt the Sudoku package (`0e6f22b91a95d75a`); Sokoban is unchanged.** The preview auto-signs
in a test user (test-mode, no production data). The implementation is not yet approved or merged in this pre-approval record; Phase 5 was subsequently merged through PR #110. See the [verification record](cartridge-phase-5-verification.md#preview)
for the route and manual probe record.

Owner-facing acceptance checklist (concrete steps and expected results):

1. **Library, menu and beta boundary.** Open Nonograms from the Library. Confirm
   the menu shows Quick Play, Play a seed, Packs, Leaderboards, History, How to
   play and Game settings, and the Nonograms theme applies to menu, settings,
   game page and runtime. With **Show beta games** off, Quick Play shows
   Difficulty only (no Variation or Grid size), and the Packs page lists only
   Sulphur-crested Cockatoos (not Painted Aviary). Enable **Show beta games**:
   Variation appears and Painted Aviary becomes available; Nonograms itself is
   still not marked as a beta game. Disable it again and confirm both disappear.
2. **Classic Quick Play.** With beta off, start Easy, Medium, Hard, Extreme and
   Genius in turn. Confirm no board preview, worker generation (no server Quick
   Play request), header context `Quick Play · <difficulty> · <size>`, and board
   sizes 5, 10, 10-or-15, 15, 15 respectively. Confirm no Grid size control is
   shown and no remembered size changes the Classic board.
3. **Color Quick Play and conditional fields.** Enable beta, choose Color:
   Grid size appears (5, 10, 15) and difficulty offers Easy/Medium/Hard only.
   Select Classic/Extreme (or Genius), then switch to Color: the difficulty
   resolves to Hard. Switch back to Classic: Grid size disappears. Start a
   Color 10×10 Medium puzzle and confirm the Color board, palette and header
   `Quick Play · Medium · 10 × 10 · 3 colors`. Select Color + 15, disable beta,
   reload and confirm the form resolves to a valid Classic selection and hidden
   values do not leak into generation; re-enable beta and confirm the remembered
   Color/15 can return.
4. **Packs.** With beta on, open Packs → Painted Aviary → Blue Egg. Confirm the
   cover, palette order (blank first), colored fill, completed-line darkening,
   conflict feedback, result sheet, and that completing a stop unlocks the next
   stop. Confirm Painted Aviary is not listed when beta is off and that an
   existing pack save still resumes.
5. **Shared header, controls and layout.** Confirm the nonogram board and
   controls render inside the shared page/header, with Fill / Mark blank / Erase
   toggles (active state shown), Undo as the secondary action, and the shared
   Hint trigger. Play with mouse/touch drag, keyboard arrows/Space/X/1–8/Delete,
   and confirm clue conflict/fulfilled feedback. Check 393×852 and 812×375 for
   no clipping/overflow, and check 200% text.
6. **Hints and accounting.** Press Hint: confirm the shared panel opens in the
   header slot without moving the board/controls, shows technique → forced
   squares → deduction, with no Apply/solve button. Reveal
   all three stages and confirm `Hints used` on the result sheet counts the hint
   once (not three times). Confirm each stage starts an eight-second cooldown
   and the Hint button shows the non-numeric cooldown fill when closed.
   Apply the deduction in parts: mark the first forced square and confirm the
   hint stays open with the same text/highlights and unchanged cooldown (no
   success feedback). Make a wrong mark and undo it, and press Hint while the
   panel is open: the original deduction, stage and highlights must keep
   showing. Close the pending hint and press Hint again: it reopens at the same
   stage for free. Mark the remaining forced squares, close the resolved hint,
   and press Hint again: the old hint is cleared and a new one is requested
   respecting the remaining cooldown. In a fresh hint, mark a forced square
   wrongly, close it, wait for the cooldown and press Hint: the old advice must
   not reopen; the board conflict drives the new request. Confirm a
   conflicting/empty hint shows its message but is not persisted or charged, and
   no hint is invented from a historical save.
7. **Hint persistence, pause and reset.** Unlock two stages, close Aviarium
   completely, reopen offline and resume: confirm the open/dismissed panel,
   viewed stage, revealed stages, usage and remaining cooldown return without a
   new charge or reset. Pause while a cooldown runs, wait, resume and confirm the
   same remaining time. Reset with confirmation and confirm marks/undo/hint
   clear while the attempt, elapsed time, `Hints used` and cooldown remain.
8. **Share and Play Seed.** Share a generated Classic attempt and confirm the
   platform sheet/backdrop/focus behavior and the `AVS1.` code. Play a seed with
   a historical v1 Classic, v1 Color and v2 Classic code and confirm preparation
   information, Start only after preparation, no board/editor switches, and that
   the receiver's Game settings (not sender options) are captured. Confirm a
   Color code is accepted with beta off, malformed/wrong-game/invalid-options/
   unsupported-version codes explain themselves and retry, and re-entering the
   same code prepares again.
9. **Game settings.** Toggle Hints off and Show timer off, reload and confirm
   persistence; start a new attempt and confirm it captures the current values,
   while a prior attempt keeps its captured values. Confirm a pack with hints
   off hides the trigger and the result metric, and the timer reappears only
   where the timer rule/preference permits (hidden in reader mode unless a pack's
   `timeTrial` rule forces it).
10. **Completion, result and leaderboard.** Complete a test-mode run with Auto
    Solve: confirm the board and controls stay in place and are disabled while
    the result sheet is open, the result shows time and `Hints used` (only when
    hints are shown), New game generates a fresh puzzle only when allowed, and
    the leaderboard row has no hint annotation. Confirm Classic tier and Color
    boards remain separate and historical rows display correctly.
11. **Titles and History/Continue facts.** Start a new Classic Quick Play and
    confirm Continue shows `Classic` with the difficulty and History shows
    `Classic` with `Grid size: 5x5`; open a historical generated Classic save
    and confirm its stored `Random puzzle` title remains; confirm Color shows
    `Color` and `Colors: N`. Confirm Painted Aviary pack trail shows the declared
    facts rather than legacy detail.
12. **Guide.** Open How to play in English and Dutch: confirm the Color and
    shared-hint copy, the goal demo's drag/tap/tools/reset/feedback, natural
    auto-sized frame, no nested scroll, and that it works without starting the
    game runtime.
13. **Accessibility, localization and layout.** Check reader mode (light/dark),
    reduced motion (no shake, status still conveyed), Dutch player/pack/hint
    copy, keyboard focus/ARIA on board and toggles, disabled controls after
    completion, and phone portrait, phone landscape, tablet, desktop and
    ultrawide layouts.
14. **Daily Challenge.** When Nonograms is in the current test-mode day's
    challenge slots (the preview's default rotation may offer only Sudoku today;
    select Nonograms in the test-mode challenge games or use the challenge test
    fixture): confirm Classic level, rules overriding hints/timer, shared header
    timer, pause/resume, Auto Solve, result sheet, review/replay and Back
    behavior.
15. **Offline and legacy download migration.** After opening Nonograms online
    (package cached), go offline and confirm Quick Play, Play a seed, pack
    playback and save resume work from the cached package and sync when back
    online. For a profile with an old `aviarium-game-nonograms` download cache,
    reload online and confirm the packaged generation installs, the old cache is
    removed only after success, and saves are preserved. Confirm removing the
    download preserves saves.
16. **Regression sanity.** Open Sudoku (Classic/Mini, hints, Play Seed) and
    Sokoban; confirm they remain functional. Confirm 2048, Zip and Minesweeper
    still use their existing legacy browser surfaces as before, and that no
    game's beta status or leaderboard data changed. Confirm the old Nonogram
    browser bundle/worker is no longer requested.

## Remaining work

- Phase 5 awaits product-owner preview, review and approval; it is not pushed or
  merged. The two contract extensions are approved and implemented; the Phase 5
  migration's own approval is pending.
- Phases 6–8 (2048, Zip, Minesweeper) and Phase 9 (cleanup/final enforcement)
  have not started and must not start without explicit approval.
- Final verification numbers, package sizes, the preview record and the known
  verification gaps are in
  [the Phase 5 verification](cartridge-phase-5-verification.md); the focused
  smokes and full browser suite passed on the final build (build16). No Phase 5
  real-device (Android/iOS installed-PWA or BOOX) pass is claimed by the
  automated checks here.
- The design-system package README was updated to describe Nonograms' use of
  the shared panel and its game-owned accounting policy.
- The focused Nonograms smoke exposed and the lead fixed a pre-existing
  preference-sync loop for nested Game settings. That platform bug fix is
  included in this branch with unit coverage and browser regression assertions;
  it is not a contract change and benefits the other games' Game settings too.
