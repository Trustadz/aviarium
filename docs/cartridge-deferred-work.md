# Cartridge migration deferred work

Status: tracking record for requirements intentionally deferred beyond Phase 1,
updated with the Phase 2, Phase 3, Phase 4, Phase 5, Phase 6, Phase 7 and
Phase 8 implementations. Phase 3 was approved by the product owner and merged
into `main`. Phase 4 was approved by the product owner on 2026-12-23 after
confirming historical-save and shared-seed-code compatibility, and was merged
into `main` through PR #108. Phase 5 (Nonograms) was approved and merged into
`main` through PR #110 on 2026-12-26. Phase 6 (2048) was approved and merged
into `main` through PR #111 on 2026-12-27. Phase 7 (Zip) was approved and merged
into `main` through PR #115 on 2026-12-27. The separate platform-owned strategic
hint panel architecture (runtime contract/protocol v3) was approved by the
product owner and is merged into `main` through PR #113. Phase 8 (Minesweeper)
is implemented locally on branch `agent/cartridge-phase8` and awaits
product-owner preview, review and approval.
The authoritative source remains
[the migration specification](cartridge-architecture.md). This file records
where each deferred architectural requirement is completed; it does not add,
remove or reinterpret a requirement. Phase 2 was approved by the product owner
on 2026-12-18 after the mandatory Android/iOS installed-PWA gate and merged
into `main`. Phase 3 was authorized, approved and merged into `main`. Phase 4
was implemented, approved by the product owner on 2026-12-23 after confirming
historical-save and shared-seed-code compatibility, merged through PR #108, and
is described below. Phase 5 uses the two optional Quick Play manifest
extensions approved by the product owner on 2026-12-23 (beta declarations and
conditional field visibility), whose approval is limited exclusively to those
extensions and recorded in
[the beta and conditional Quick Play record](cartridge-contract-proposal-beta-and-conditional-quick-play.md);
the Phase 5 migration was approved and merged through PR #110; the later
platform-owned strategic hint panel change is a separate owner-approved
architecture change merged through PR #113.

The preserved architectural requirements and phase sequence are unchanged
except that section 3.20 was strengthened by product-owner direction in Phase 3
to record the permanent contract-governance rules, section 3.14 records the
Phase 4 product-owner direction for the shared gameplay header and control
variants, and section 3.15 records the Phase 4 product-owner direction for the
shared strategic hint panel (later moved to Aviarium's platform-owned panel by the separate 2026-12-26 change). Sections 3.11 and 4 make the product-owner
active-elapsed-time requirement explicit as a clarification of the required
attempt `elapsedMs`, adding no field, protocol or schema. The Phase 5
implementation is recorded against the same requirements; its approved beta
declarations and conditional Quick Play fields are contract extensions limited
exclusively to those two extensions (sections 3.16.1 and 3.18 record the
direction). The implementation-baseline note, opening status and final
current-baseline section were refreshed after Phase 4 merged, after Phase 5
merged and for the Phase 6 branch; the top provenance note records this. No
deferred requirement was removed.

Phase 1 completed the baseline, data-only manifests, generated registration,
game-owned locale resources, guide/demo references, theme declarations,
presentation-fact schema for saves/completions, dependency enforcement and
temporary adapter boundaries. Phase 2 implements the shared isolated runtime
mechanism and the Sokoban gameplay-shell proof; the remaining obligations are the
real-device acceptance gate, the proof game's non-gameplay legacy surfaces and
the later game/cleanup phases.

## Phase 2 — Isolated runtime host and gameplay-shell proof (implemented)

Phase 2 owns the shared platform mechanism and the proof game. It is responsible
for:

- the platform-supplied opaque runtime host and its typed, versioned protocol:
  initialization, mode/capability negotiation, state restore, checkpoints,
  completion, milestones, pause/resume/suspension, reset and new-game requests,
  settings, review/seed-review/demo modes, control availability, share payloads,
  resource delivery, errors and shutdown;
- authorization checks for runtime identity, mode, attempt identity, channel
  ownership and stale/invalid/duplicate messages;
- mode restrictions: demo and seed-review cannot create attempts, saves,
  completions, leaderboard entries or Challenge claims; game-specific
  computation runs only in a visible game-content surface, never in a hidden
  runtime;
- shared surfaces render manifest data without starting or executing game
  components; replace the remaining `game.preview` rendering on History (and any
  Library Hero fallback) with static manifest artwork and do not add a dynamic
  thumbnail or preview-generation subsystem;
- self-contained cartridge packaging: main module, worker, CSS and all declared
  resources delivered through the approved resource mechanism, with no
  same-origin runtime script/worker dependency;
- package verification before activation, safe activation of cached resources,
  preservation of a working package during interrupted updates, and no
  activation of an incompatible or unsafe package; use the existing asset-update
  architecture for genuine runtime incompatibility, do not force a game download
  solely for shared component styling, and keep older compatible packages
  playable without a new design-system version framework;
- integration with Aviarium's actual production build and service worker for
  shell and package caching; the platform service worker must not be required to
  control the opaque runtime;
- CSP and script-initiated network restrictions, resource access limited to the
  current verified package, preservation of server authentication/authorization,
  SameSite cookies, CSRF and normal API protections, and the documented
  self-navigation limitation;
- the platform top bar and fixed control set, including order, availability,
  theme colours, completion/review/pause states, test-only Auto Solve, removal of
  Leaderboard navigation, unreachable Settings and unused Finish, keyboard/touch
  and screen-reader behavior;
- platform-owned Pause/Resume presentation, automatic visibility/background
  pause, dialog/overlay suspension and hiding gameplay information from view and
  assistive technology;
- Reset confirmation and same-attempt reset semantics owned by the platform;
- test completion in test environments, production non-exposure, and the
  offline test-environment identity and queue-origin association required by
  section 3.13;
- platform-owned Share and share-sheet integration through the contract;
- the shared design-system package, bundled into the runtime, including
  conventional controls, theme tokens, platform labels, reader mode and
  reduced-motion behavior;
- keyboard shortcut forwarding for platform controls;
- **level and pack presentation facts:** Phase 1 persists presentation facts on
  saves and completions only. Phase 2 owns the generic schema/storage/fallback
  extension for individual level and pack records and their rendering on shared
  surfaces; each game phase supplies its own level/pack facts. This closes the
  Phase 1 deferral identified in section 3.7;
- the deliberately misbehaving runtime and isolation/network negative tests,
  including the documented browser self-navigation limitation;
- the mandatory Android and iOS installed-PWA acceptance gate (owner-confirmed),
  BOOX deferred by the owner for now, and baseline startup, memory and
  package-size measurements using the production build and service worker;
- proof that the platform can add a compliant game without generic platform
  changes, the platform cannot read game document internals, game CSS/JS does
  not enter platform documents, inactive runtimes are destroyed, suspended
  runtimes cannot progress hidden, messages cannot cross runtimes, and cached
  launch works offline;
- removal of the legacy compact seed-share game-id branch in `main.tsx` when the
  platform player shell replaces it.

The implementation obligations above are complete in the Phase 2 branch. The
measurements in the final bullet were recorded in
[the Phase 2 verification record](cartridge-phase-2-verification.md). The owner
has confirmed the Android and iOS installed-PWA gate; BOOX is deferred by the
owner for now. The owner approved Phase 2 on 2026-12-18. Phase 2 was merged
into `main` through PR #106.

## Phase 3 — Sokoban migration (approved and merged into main)

The Phase 3 implementation on branch `agent/cartridge-phase3` completes
Sokoban's migration. The product owner approved the prepared-level handoff and
runtime contract/protocol v2 change before implementation, with the amendment
that internal level preparation is independent of Play Seed and Share. The
implementation follows that approval:

- Sokoban's Quick Play menu/form, seed review and headless preparation, guide
  demos, menu, result standings and leaderboard annotations run through the platform's
  generic surfaces and the isolated runtime. The remaining browser-only
  Sokoban modules and their architecture exceptions are removed; the server
  adapter is the only platform import of the Sokoban game package.
- `prepared` is accepted only from `seed-review`; `seedInput` carries a shared
  seed code or a raw seed with generator version and game options. Existing
  approved level data is passed through without unnecessary regeneration. The
  mechanism is not tied to Play Seed or Share.
- The server derives quick-play descriptors from runtime-generated levels,
  resolves board keys through `/api/games/:game/leaderboard-key`, and retains
  presentation facts on leaderboard results for generic annotations.
- Runtime game metadata and platform theme CSS are generated at build time from
  the existing game definition and manifest, so the browser does not import a
  game definition for Sokoban. Vite development serves the same verified
  package shape through Cache Storage.

The evidence is in [the Phase 3 report](cartridge-phase-3-report.md) and
[verification record](cartridge-phase-3-verification.md). Automated checks
passed, the owner's manual preview and play-testing review completed, and the
branch was merged through PR #107. No Phase 4 work had started at that point.

Remaining transitional items after Phase 3 (updated by Phases 4, 5, 6, 7 and 8):

- No game remains on its legacy browser adapter: Phase 7 removed Zip's legacy
  files and Phase 8 removed Minesweeper's. All six games now use the manifest
  runtime path. The unused legacy bridges and transition infrastructure are
  scheduled for Phase 9 removal.
- The legacy compact seed-share game-id branch in `main.tsx` was removed with
  the last legacy game, along with its frozen architecture exception.
- Platform-owned game-menu mascot sizing and marketing copy that names Sudoku
  remain shared-surface styling/copy, matching the Phase 3 treatment; they do
  not execute game code. The shared challenge-row theme for Sudoku now comes
  from the manifest palette rather than a game-specific CSS block.
- BOOX expectations and per-device performance remain outstanding; the Android
  and iOS installed-PWA gate and cache persistence across full termination were
  owner-confirmed for Phase 2.
- Phase 5 subsequently migrated Nonograms (merged through PR #110), Phase 6
  migrated 2048 (merged through PR #111), Phase 7 migrated Zip (merged through
  PR #115) and Phase 8 migrated Minesweeper locally (below); Phase 9 completes
  cleanup and final enforcement.

## Phase 4 — Sudoku migration (approved and merged, including the 2026-12-22 refinement and 2026-12-23 simplification)

The Phase 4 implementation (delivered on branch `agent/cartridge-phase4` and
merged through PR #108) completes
Sudoku's migration without a contract change. It uses the approved runtime
modes, prepared-level handoff, presentation facts, executable game contract and
standard controls already present on `main`:

- Sudoku's gameplay, number pad and tools, undo/redo, strategic hint flow,
  guide demos, theme/reader CSS, worker generation and completion feedback run
  in `packages/sudoku/runtime/`. The legacy `apps/web` Sudoku modules, browser
  CSS and messages are removed, and the architecture exception is reduced to
  the server adapter.
- Quick Play and seed review prepare levels in the package's declared worker,
  online and offline. Existing approved level data is reused without
  regeneration. The browser does not call the server Quick Play endpoint.
- Existing saves, historical levels, rulesets, generator versions and seed
  identity remain valid. The optional game-save field `hintCooldownPausedAt`
  freezes a hint cooldown while the platform holds the paused state; older
  saves omit it. Historical generated levels keep their titles; new Mini
  Sudoku titles localize from the game locale.
- Packs remain playable and progressive. Pack APIs include server-materialized
  levels and platform-resolved board keys, cached with the pack for offline
  playback; shared pack surfaces no longer execute a game definition. Sudoku
  supplies level/pack facts for authored levels and completion facts for hint
  usage. Shared leaderboard annotations use the declared `Hints used` fact;
  historical rows without facts keep their stored shape.
- The platform shell forwards Daily Challenge rules to the runtime preferences,
  keeps the legacy favorite key, Continue detail and replay notice, and retains
  the standard Pause/Resume, Reset confirmation, Share, Auto Solve and result
  flows.
- The 2026-12-23 carousel prototype was rejected by the product owner and
  removed. Strategic hints use a single compact shared panel: title row with a
  dedicated close, explanation area, and bottom previous/next arrows with
  centred dots. Arrows have no separate backgrounds/borders and are hidden
  without shifting layout when no stage exists; the forward arrow keeps the
  circular cooldown ring and no numeric countdown. Simple swipes and keyboard
  left/right revisit revealed stages only. The Hint button glows an open panel
  without shaking or advancing it and shows a non-numeric closed-button cooldown
  fill; unresolved hints reopen. Sudoku now persists the unresolved hint
  identity, revealed/viewed stages, open/dismissed panel, usage and cooldown in
  its game-owned attempt save; restore revalidates identity and historical saves
  without hint state restore none. Phase 4 is approved and merged. Phase 5 subsequently
  migrated Nonograms; see below.
- Completed games keep their gameplay controls rendered in the same positions
  and use the shared disabled presentation; board/control geometry remains
  stable while the platform result sheet is open. Sudoku and Sokoban both have
  browser coverage for this lifecycle. The platform result-sheet path does not
  inspect cartridge DOM.
- Share and Reset now use a shared native platform modal with a full-viewport
  backdrop, background inertness, focus containment and focus restoration after
  closing; the gameplay top bar, header, board and controls cannot be used
  behind it. Shared game-menu layout also keeps Back interactive where
  decorative mascot/title artwork overlaps its hit area. Both migrated menus
  are covered.
- The 2026-12-22 refinement moves personal gameplay settings into Aviarium's
  platform-owned per-game Game settings surface, persisted in the
  `gameSettings` preference namespace with legacy flat-key fallback. New
  attempts capture the receiver's current settings; existing attempts retain
  their save's settings; pack and Challenge rules still override. Sokoban
  declares no settings and no destination is invented.
- Play Seed is a platform-owned raw-code intake with debounced cartridge
  preparation, puzzle information and bounded retryable failures. There is no
  Load seed, board-setting or gameplay-option editor, and no attempt before
  Start. The receiver ignores sender options and uses its current settings. The
  repeated-same-code stall was fixed by removing the Load control and keying
  preparation by request. Seed identity and the AVS1 code format are unchanged.
- Isolated guide examples auto-size to content through the platform host; the
  example wrappers do not impose fixed heights or nested scrolling. Game-menu
  actions use the shared platform icon mapping, the Game settings destination
  is platform-owned, and runtime challenge review/replay uses Back.
- **Approved contract extension:** dependent Quick Play option availability is
  declared with optional per-choice `requires` dependencies. The product owner
  approved this extension on 2026-12-22; Sudoku declares that Hard, Extreme and
  Genius require Classic size, the platform filters and resolves choices, and
  manifest validation rejects invalid/cyclic/unsatisfiable dependencies. The
  runtime and server still validate combinations. This was the only known
  dependent-option gap.
- The expanded Phase 4 direction also reduces Sudoku's secondary action grid to
  exactly `Undo`, `Redo`, `Notes` / `Auto notes`, `Erase`, `Hint`, with six
  equal grid cells and no spanning or pushed row. Mini uses a 3 × 2 number pad;
  Standard uses 5 top / 4 bottom centered number rows. These remain
  game-owned layout while using the shared buttons.
- The expanded Phase 4 product-owner direction adds the shared gameplay page
  shell and `GameplayHeader` to the design system. Sudoku and Sokoban render it
  inside their isolated runtimes: the game name is the primary heading, the
  context line carries mode/difficulty/pack/level metadata, and the compact
  timer (and optional score) stay local to the runtime. Sokoban's Time and Eggs
  home statistic cards and its panel headings are removed; its timer is in the
  shared header. Primary inputs use the filled primary button, secondary
  actions the outlined button, and toggles the shared `aria-pressed` state.
  `Undo move` is replaced by `Undo`. The shared page padding also fixes the
  Sudoku title and bottom Hint clipping at the cartridge viewport. Contract and
  protocol were not changed. Future phases inherit these standards.
- Pause stops gameplay time and freezes the hint cooldown; Resume continues the
  same attempt and the same remaining cooldown. Reset keeps attempt identity,
  elapsed time and hint accounting.
- At Phase 4 completion the other four games remained on their legacy browser
  adapters; Phase 5 subsequently migrated Nonograms, Phase 6 migrated 2048,
  Phase 7 migrated Zip and Phase 8 migrated Minesweeper. Sokoban's runtime
  gameplay and controls remain functional and are
  covered by the browser suite; its presentation now uses the shared
  header/control standards.

The evidence is in [the Phase 4 report](cartridge-phase-4-report.md) and
[verification record](cartridge-phase-4-verification.md). Automated checks passed;
the product owner approved Phase 4 on 2026-12-23 and merged it through PR #108.
Phase 5 was subsequently implemented, approved and merged through PR #110 and is recorded below.

## Phase 5 — Nonograms migration (approved and merged into main through PR #110)

The Phase 5 implementation, merged into `main` through PR #110 on 2026-12-26,
migrates Nonograms to the isolated cartridge runtime. It uses the two optional manifest extensions approved by the product
owner on 2026-12-23, limited exclusively to those extensions: beta declarations
for Quick Play choices and built-in packs, and conditional Quick Play field
visibility reusing the existing `requires` shape. The decision record is
[the beta and conditional Quick Play record](cartridge-contract-proposal-beta-and-conditional-quick-play.md).
At Phase 5 approval, manifest schema version 2, runtime contract version 2,
package format version 1, the Nonograms save formats (1 and 2), ruleset (1),
seed formats and executable game contract were unchanged; the package version
became 2 for the prepared-level handoff. The later platform-owned strategic
hint panel change advances the runtime contract/protocol to version 3 and package
versions for packaged runtimes to 3 while preserving manifest schema 2, package
format 1 and all game save/seed contracts; cached contract-2 packages remain
playable on new hosts. Phase 5 was merged through PR #110, Phase 6 through PR #111 and Phase 7
through PR #115 on 2026-12-27; the platform hint change was merged through PR
#113, and Phase 8 is implemented locally on branch `agent/cartridge-phase8`
and awaits preview and approval.

- Nonograms' gameplay, board, clues, Color palette, pointer/keyboard input,
  undo, hint trigger (the platform hint panel was added later), Pause/Resume, Reset, Share, Play Seed,
  completion/result reporting, new game, guide demo and CSS run in
  `packages/nonograms/runtime/`. The runtime uses the shared `GameplayHeader`,
  `cds-gameplay-page` shell, `cds-button` variants and the game-placed strategic
  hint trigger; the platform now owns the hint panel under the separate
  platform-hint change, while the board and Color palette remain game-owned. The legacy
  browser player, guide, hint drawer, Color helper, stroke helper, quick-play
  worker, CSS, platform messages, the legacy theme block and architecture
  exceptions are removed. The server adapter and `nonogram-boards.ts` remain the
  only platform imports of the Nonograms package.
- Quick Play and seed review generate in the package's declared
  `nonogram-quick-play` Blob worker online and offline. Play Seed accepts the
  historical `AVS1.` v1 Classic, v1 Color and v2 Classic codes and rejects
  unknown fields, unsupported versions and invalid options; sender options are
  not adopted. Share emits the same code format with the played Hints/Timer
  options. Historical fixed codes replay the same boards and IDs.
- Nonograms adopts the shared hint panel while preserving its policy: one
  `hintsUsed` per newly requested hint (not per stage), an eight-second cooldown
  on each newly revealed stage with per-stage resets, pause-aware cooldown and
  persisted unresolved hint identity, revealed/viewed stages, open/dismissed
  panel, usage and remaining cooldown in the attempt save. Restore revalidates
  the hint against the board; historical saves without hint state restore none.
  Conflict/no-hint messages are ephemeral; marking a forced square or applying
  the deduction resolves the hint. The legacy card-based hint surface was
  removed. The guide copy's hint paragraph was minimally corrected for the
  shared panel behavior.
- The game-owned save keeps format 1/2 and ruleset 1 and adds optional
  `hintCooldownPausedAt` and `hintState` fields; historical saves load and
  restore no invented hint. Reset drops the hint while keeping the attempt,
  elapsed time, `hintsUsed`, cooldown (including paused cooldown) and pack
  fields. Pause stops active time and freezes the hint cooldown.
- New v2 generated Classic levels use `Classic`; frozen v1 Classic keeps
  `Random puzzle`; v1 Color uses `Color`; historical stored titles remain
  (historical generated Classic levels show `Random puzzle` in shared
  Continue/History until regenerated). Level facts are `gridSize` (`5x5` token)
  and Color `colors`; locally prepared levels carry the same facts for offline
  History. No completion facts are added: legacy had no leaderboard hint
  annotation, so `Hints used` remains a result-sheet metric only.
- Built-in packs and progression remain; Painted Aviary pack levels and Color
  saves already held remain as before. Pack rules (`hints`, `hideClueConflicts`,
  `timeTrial`) still override player settings. The legacy browser `packIsBeta`
  hook is replaced by manifest `betaPacks`.
- Hints and Show timer are declared in `options.playOptions` and edited in the
  platform-owned **Game settings** surface (`gameSettings` namespace with legacy
  flat-key fallback); new attempts capture current settings and existing
  attempts keep their captured values. Quick Play no longer has an Options
  section.
- Color Quick Play and Painted Aviary remain beta content within stable
  Nonograms, declared data only (`beta` on the Color choice and `betaPacks`). The
  platform hides beta choices/packs while **Show beta games** is off, resolves
  stale selections to valid non-beta choices and persists no hidden choice.
  Quick Play keeps per-field selection storage; the legacy single JSON
  `nonogram-options` selection key is not migrated. Grid size is offered only
  under Color via field-level `requires`; Variation is hidden when only Classic
  is offerable; Classic hides and never sends Grid size; Classic→Color resolves
  Extreme/Genius to Hard by the approved nearest-valid-lower rule (legacy used
  Medium). Color seed codes remain accepted regardless of the beta preference.
  Nonograms remains stable; Color leaderboard boards are not hidden by the beta
  declaration.
- Presentation-fact ownership, platform vocabulary and shared surfaces: the
  platform-owned `Color` label was added to `standardPlatformLabelKeys` because
  leaderboards use it for Color Nonograms; `Grid size` stays platform-owned and
  `Colors` is game-owned. Shared token/evaluation and hint presentation remain
  design-system-owned; hint content, cooldown policy, accounting and persistence
  remain Nonograms-owned.
- The service worker migrates an existing legacy `aviarium-game-nonograms`
  download cache to the packaged runtime on an online check: the packaged
  generation is stored first, the old cache is removed only after success, and
  saves live separately. Offline migration without network defers to the next
  online check.
- The public Phase 5 API/contract additions are only the two approved optional
  manifest extensions. The platform-general changes are: `betaPacks` support
  replacing `WebGame.packIsBeta`; the Quick Play resolver/filter extensions in
  `packages/cartridge-sdk` and `GameQuickPlay`; the service-worker legacy-cache
  migration; and the `Color` standard label. No runtime protocol, package
  format, presentation-fact schema or executable game-contract change was made.

The evidence is in [the Phase 5 report](cartridge-phase-5-report.md) and
[verification record](cartridge-phase-5-verification.md). Final command and
preview results are recorded there by the lead; Phase 5 was approved and merged
into `main` through PR #110.

## Phase 6 — 2048 migration (approved and merged into main through PR #111)

The Phase 6 implementation, merged into `main` through PR #111 on 2026-12-27,
migrates 2048 to the isolated cartridge runtime. It added no platform–game
contract change at approval: manifest schema version 2, runtime contract version
2, package format version 1, the 2048 save format (1), ruleset (1), generator
version (1), seed descriptors and the executable game contract were unchanged;
the package version became 2 for the prepared-level handoff. The separate
platform hint panel change advances the runtime contract/protocol to version 3
and rebuilds the 2048 package under it (package version 3) without changing
2048's gameplay, saves or seeds.

- 2048's gameplay, board, tile motion, touch and keyboard input, guide demo,
  milestone celebration, Auto Solve, result reporting, new-game flow and CSS run
  in `packages/game-2048/runtime/`. The runtime uses the shared
  `GameplayHeader`, `cds-gameplay-page` shell and `cds-button` guide variants.
  The legacy browser player, board, guide, CSS, messages and adapter are removed.
- Pause/Resume is platform-owned and stops active time and tile motion.
  Test-environment Auto Solve plays a deterministic legal direction cycle from
  the current save, producing a server-verifiable complete turn log. Reaching
  2048 remains a milestone and never opens the result sheet; the run continues
  after the celebration. Game over remains the completed attempt.
- All user-facing seed sharing, Play Seed, seed codes and seed-based exact-board
  replay are removed from 2048, including guide copy, manifest capabilities and
  leaderboard actions. 2048 also no longer offers a History destination.
  Internal deterministic seeds, seed data, Quick Play descriptors, challenge
  replay inputs, save replay and server validation remain. The legacy seed-code
  helpers were removed.
- The manifest `seedSharing` capability now gates leaderboard seed codes and
  exact-board replay in platform responses; runtime History support follows the
  manifest `history` menu action; and Challenge level views expose the existing
  optional seed and generator version so deterministic runtimes can reproduce
  ongoing spawns. These are platform-internal changes using existing manifest
  and level fields, recorded in the [Phase 6 report](cartridge-phase-6-report.md).
  The light and dark game surfaces use the current-release game-page colours.
- Score and Time to 2048 boards, their labels, the no-cooldown posting behavior,
  historical migrations 029 and 034, presentation facts, Saved history and
  offline package restore remain. Historical leaderboard rows keep stored seed
  data internally but the platform exposes no user-facing seed code or replay.

The evidence is in [the Phase 6 report](cartridge-phase-6-report.md) and
[verification record](cartridge-phase-6-verification.md). Phase 6 was approved
by the product owner and merged into `main` through PR #111 on 2026-12-27.

## Phase 7 — Zip migration (approved and merged into main through PR #115)

Zip's Phase 7 implementation migrates its gameplay, board, next-step hint,
guide demonstrations, seed preparation and settings into
`packages/game-zip/runtime/`; uses the platform gameplay shell for Pause/Resume,
Reset confirmation, Share, test-environment Auto Solve, the result sheet and
offline package restore; preserves the measured difficulty, five-tier boards,
save/rules/generator compatibility, historical saves, seed codes, leaderboard
boards and Daily Challenges; and removes Zip's legacy browser files and its
cache-floor branch from the shared seed pool. Quick Play uses the generic
platform rated seed pool with a bundled curated-board fallback, and leaderboard
rows render hints used through the declared presentation fact. No platform–game
contract change was made. The evidence is in the
[Phase 7 report](cartridge-phase-7-report.md) and
[verification record](cartridge-phase-7-verification.md).

## Phase 8 — Minesweeper migration (implemented locally; awaiting product-owner approval)

Status: Phase 8 (Minesweeper) was authorized by the product owner on
2026-12-27 and is implemented locally on branch `agent/cartridge-phase8`, based
on `main` at `505e99d`; it awaits product-owner preview, review and approval and
is not pushed or merged. The migration completes Minesweeper's runtime package,
Pause/Resume, test-environment Auto Solve, Share, removal of Reset without a
replacement, leaderboard and presentation-fact behavior, Daily Challenges,
historical saves, offline package restore, guide and documentation updates, and
removal of the legacy browser player, guide demo, CSS, adapter and browser
registry entries. Quick Play and Play Seed keep using the shared rated seed pool
through the generic runtime platform metadata and helpers; no platform–game
contract change was made. The implementation and verification records are
[the Phase 8 report](cartridge-phase-8-report.md) and
[the Phase 8 verification](cartridge-phase-8-verification.md).

Minesweeper's explicit legacy browser file list is now empty, and its allowed
importer list contains only the server adapter. The explicit legacy browser
lists for all six games are now empty; removing a file from a list is expected
and requires updating the frozen snapshot. Adding an exception requires
product-owner approval.

## Phase 9 — cleanup and final enforcement

Phase 9 completes the remaining platform/enforcement work:

- remove legacy browser adapters and the executable presentation registry;
- remove per-game top bars and redundant controls, obsolete platform
  attempt-deleting Reset behavior, unreachable Settings and unused Finish
  controls, duplicate HintDrawer implementations, old
  game-specific pause panels and navigation controls, and platform game CSS or
  other obsolete integration;
- remove every temporary migration exception, including the frozen legacy game
  UI/adapters and the remaining marketing/pack-cover game-id branch in
  `LibraryHero.tsx` (the compact share branch in `main.tsx` was removed with the
  last legacy game);
- finalize top-bar, pause, reset, test-environment, shared-design-system, hint
  and localization enforcement and verify all six games use the common
  architecture;
- ensure conventional shared components are used where applicable, with no
  game-specific copies or forks; ensure the shared strategic hint design-system
  package keeps only the game-placed trigger while Aviarium renders the panel
  generically, with no game-specific solving algorithms or content; and ensure
  shared packages cannot import platform internals or game code;
- final visual, component, integration and conformance checks for shared
  controls and states (browser isolation alone is not claimed to prove visual
  consistency) and final accessibility verification;
- implement and verify the beta-graduation rule: a game-scoped leaderboard wipe
  including Challenge standings, with guards so beta-era results cannot enter
  stable leaderboards after the wipe even when synchronized later or generated by
  an older installed beta cartridge, while preserving unrelated saves,
  completions, published levels and other history;
- verify stable-game save/generator/ruleset/leaderboard compatibility across all
  six games, plus final accessibility, responsive, reduced-motion and visual
  conformance checks;
- update agent instructions, architecture docs, game contract, new-game rules,
  design docs and the final baseline contract, and finalize the provisional
  contract after the isolation mechanism and all six games are verified;
- finalize game-owned localization resources and shared-surface vocabulary for
  offline language switching and the documented fallback chain, without
  duplicating platform-owned strings;
- verify there is no second browser execution architecture and that adding a
  compliant game still needs no generic platform implementation change;
- run final verification and report.

## Contract governance

Contract changes follow
[the cartridge contract governance](cartridge-contract.md#contract-governance).
The Phase 2 baseline is accepted, so every addition, removal or semantic change
requires explicit product-owner approval before implementation, including
optional and backwards-compatible extensions. Approval of a migration or a new
game does not authorize a contract change. No phase may silently expand, bypass
or circumvent the contract or add game-specific exceptions to generic platform
infrastructure.

## Deliberately completed in Phase 1 (not deferred)

- data-only manifests, generated registration and build-time validation;
- game-owned locale resources and guide demo reference checks;
- theme token declarations checked against the current CSS;
- server/browser registry extraction behind explicit adapters;
- presentation facts on saves and completions;
- dependency/CSS/framework boundary enforcement, frozen exception lists and
  deliberate-violation tests;
- mandatory CI execution of manifest and architecture checks;
- preservation of the specification and Phase 0 evidence.
