# Cartridge migration Phase 7 report

Status: **implemented locally on branch `agent/cartridge-phase7`; awaiting
product-owner preview, review and approval; not pushed or merged; Phase 8 not
started.** The branch is based on `main` at `aadd63e` (PR #113, the merged
platform-owned strategic hint panel). The product owner authorized the Phase 7
Zip migration on 2026-12-27. No platform–game contract change was made.
Automated results, package details, preview probes and known verification gaps
are recorded in the
[Phase 7 verification record](cartridge-phase-7-verification.md).

## Authorization and baseline

- The required documents were read before implementation: `AGENTS.md`, the local
  workspace instructions, the migration specification, the cartridge contract,
  the deferred-work record, the new-game rules, the testing guide, the
  architecture document and the Phase 6 report and verification record.
- `main` already contained Phases 1–6 and the merged platform-owned strategic
  hint panel (PR #113). The branch starts from that latest `main`.
- Zip uses the approved runtime contract and protocol versions supported by the
  host (current contract 3, protocol 3). No runtime mode, protocol message,
  presentation-fact shape, manifest-schema version or executable game-contract
  field was added.
- The browser no longer imports Zip's game definition or legacy player.
  `apps/server/src/cartridge-adapters.ts` is the only platform import of the Zip
  package, matching Sokoban, Sudoku, Nonograms and 2048.

## What Phase 7 delivered

### Isolated runtime and lifecycle

- Zip now runs in `packages/game-zip/runtime/` as a self-contained package with
  its main entry, bundle styles, guide demonstrations, generation worker and
  package version 2. The package declares `gameplay`, `review`, `seed-review`
  and `guide-demo` modes and the `zip-quick-play` worker.
- The runtime renders the shared `GameplayHeader` and `cds-gameplay-page` shell.
  The header shows `Zip` as the primary heading and `Quick Play · <tier>` or
  `Daily challenge · <tier>` as the context line, with the active timer when
  Show timer is on. Zip keeps its board, line, walls, checkpoints, focus glow,
  reduced-motion and reader-mode presentation.
- The runtime owns the board path, drag and tap rules, exact-route erasure,
  arrow-key extension, Backspace/Delete undo, R-as-platform-Reset shortcut,
  guide demos, save/restore, active time, hint accounting, hint cooldown and
  completion reporting. The legacy leaderboard button is gone; completion
  navigation uses the platform result sheet.
- The platform owns the top bar, Pause/Resume, Reset confirmation, Share,
  test-environment Auto Solve, the result sheet, New game navigation and all
  dialogs. Auto Solve solves the current board and completes the attempt through
  the normal result lifecycle, rather than only filling the line.
- Zip's How to Play demonstrations (`board` and `correction`) now run in the
  isolated guide-demo runtime. Written guide content remains platform-rendered
  from the manifest and game locales.
- The existing Zip download cache migrates to the packaged cartridge through the
  shared service-worker legacy-cache path on the next online check. The old
  cache is removed only after the package is stored; saves live separately.
  The packaged runtime is cached for offline play and restores.

### Saves, historical levels and compatibility

- Zip's save format 2, ruleset 2, generator version 8, level IDs and revisions,
  seed codes, visible board content, proof paths, unique-solution rule,
  measured Easy–Genius tiers, generation and grading are unchanged.
- The game-owned save adds optional `hintCooldownUntil` and
  `hintCooldownPausedAt` timestamps so Pause freezes the seven-second hint
  cooldown and Resume continues from the same remaining time. Historical saves
  without them load and restore no invented cooldown; saves written while paused
  resume from the frozen remaining time. The save format and server validation
  remain unchanged.
- Reset preserves the attempt identity, elapsed time, hint accounting and
  cooldown; it returns the line to checkpoint 1 with platform confirmation.
- New game creates a fresh generated board at the same measured tier and keeps
  the captured play options. Historical generated Play Seed levels retain their
  stored title; newly prepared seed-review levels use the measured tier as their
  title and difficulty, matching the server materialization.
- The game still records active gameplay time in `elapsedMs` even when Show
  timer is off or the board is in reader mode. Pause and platform dialogs stop
  active time; Resume continues the same attempt.

### Next-step hint and Pause-aware cooldown

- Zip keeps its game-owned next-step hint: a hint advances exactly one cell on
  the current correct flow, or rewinds an off-flow line to the last correct cell.
  It is not a strategic multi-stage hint and does not use the platform strategic
  hint panel.
- The existing seven-second cooldown, disabled cooling button, active button
  treatment and bottom-fill progress are preserved. Pause freezes the cooldown;
  Resume continues with the same remaining time. Moves, Undo, Reset and reopening
  do not start or reset the cooldown.
- Hints used still appear on the result sheet when hints are enabled and are
  reported through the declared `hintsUsed` presentation fact. Leaderboard rows
  render **Hints used: N** only when at least one hint was used; historical rows
  without the fact keep their stored shape and hints never change rank.

### Seed pool, Quick Play, Play Seed and Share

- Quick Play keeps the five measured tiers and the platform-rated seed pool. The
  generic runtime Quick Play path now prefetches the tier lists, chooses an
  approved pool seed for the selected tier and passes it through the existing
  runtime preparation input. The platform reports the play through the existing
  seed-pool API. The Zip-specific cache-floor branch in the shared seed pool is
  removed; the generic cache floor applies.
- When no approved pool seed is available (offline or cold pool), Zip prepares
  an instant bundled curated board of the requested tier. A provided approved
  seed is regenerated deterministically in the declared `zip-quick-play` worker
  so the runtime and server agree.
- Play a seed accepts Zip's current-version `AVS1` code, rejects wrong-game,
  unsupported-version, malformed and unexpected board settings, regenerates the
  board, shows its measured tier, and captures the receiver's current Game
  settings. Shared-seed starts report through the existing seed-pool API. The
  seed code remains the platform-owned `AVS1` format with an empty board payload.
- Share is supplied by the platform top bar from the runtime's share payload.
  It carries the generated or challenge seed, generator version and current
  effective play options. Non-generated levels issue no share code.
- The URL/title/options for z-seed codes are unchanged. The runtime validates the
  seed version and ignores sender play options.

### Leaderboards, presentation facts and Daily Challenges

- Zip's five measured-tier Quick Play boards (`quick:easy` through
  `quick:genius`) and level boards, time result, lower-is-better direction,
  30-day per-puzzle cooldown, seed codes and replay links are unchanged.
- Completion presentation facts declare `hintsUsed`; historical leaderboard rows
  and saves without that fact keep their stored shape.
- Zip remains challenge-capable through the existing server `GameDefinition`
  generation and leaderboard hooks. Challenge option groups (`tier`, `zipHints`,
  `zipTimer`), challenge seed reservation, measured-tier challenge results and
  the stable leaderboard wipe history are unchanged. Challenge rules still
  override the player's Hints and Show timer settings.

### Removed legacy integration

- Removed the legacy browser files: `apps/web/src/Zip.tsx`, `ZipBoard.tsx`,
  `ZipGuide.tsx`, `zip-client.ts`, `zip-web.tsx`, `zip.css`,
  `zip-leaderboard-tags.ts`, and their deleted tests.
- Removed Zip from `apps/web/src/cartridge-definitions.ts` and the legacy adapter
  map in `apps/web/src/registry.ts`; the architecture boundary config now records
  only the server adapter as a Zip importer and classifies Zip's runtime CSS
  under the game package.
- Moved Zip player, board, guide-demo and shape copy to
  `packages/game-zip/locales/` and removed the corresponding game-owned copy
  from the platform message catalog. Platform API validation errors remain.
- Removed the platform Zip theme/play CSS and the legacy live-preview rule; the
  manifest theme now supplies `#f2effa` (light) and `#18152a` (dark) game-page
  surfaces, matching the current-release game page. The Library card artwork
  styling and marketing announcement remain platform/library presentation.
- Removed Zip's compact legacy share branch from `main.tsx`; Minesweeper's
  temporary branch remains until Phase 8.

### Platform changes required to preserve Zip behavior

These are platform-internal changes that use existing manifest, seed-pool and
level fields and add no contract field:

1. **Rated Quick Play seed selection.** Generated game metadata exposes the
   game definition's ordered rating tiers; the generic runtime Quick Play form
   prefetches them and passes the selected approved seed through the existing
   `seedInput` raw-seed field. Games without a rated pool are unchanged. The
   runtime remains responsible for generation and validation.
2. **Shared-seed reporting.** The platform Play Seed screen reports a shared
   start through the existing seed-pool route for pool-enabled games; other
   games are unchanged.
3. **Cache-floor cleanup.** The Zip-only cache-floor branch was removed from the
   shared seed pool; the generic floor remains for all pool games.
4. **Presentation fact rendering.** Zip declares `hintsUsed`; the existing
   shared tag renderer and presentation-fact pipeline render it for leaderboard
   rows. No game-id branch or new fact shape was added.

## Contract governance and verification

- No contract change was proposed or made. Manifest schema version 2, runtime
  contract/protocol version 3, package format version 1 and the executable game
  contract are unchanged. Zip's package version advances to 2 because the built
  runtime changed.
- The engine remains authoritative: the runtime produces a valid path and the
  server still validates the visible board rules, checkpoint order, walls,
  playable cells and completed-path coverage. No game-id exception was added to
  generic platform infrastructure.

Required checks, focused smokes, full browser suite, package details and preview
probes are recorded in the
[Phase 7 verification record](cartridge-phase-7-verification.md).

## Preview and manual acceptance checklist

The preview runs from this worktree against the production build, a disposable
test database and the configured public HTTPS test origin (reachable over the
LAN through the same relay pattern as Phases 2–6) with `TEST_ENVIRONMENT=true`
and `TEST_ENVIRONMENT_ALLOW_LAN=true`; the address is shared in the handoff
message and is not committed. The preview auto-signs a test user. Use
`/games/zip` for the scenarios below.

1. **Library and menu.** Open the Library and Zip. Confirm the menu shows Quick
   Play, Play a seed, Leaderboards, History, How to play and Game settings, and
   the Zip theme applies to the menu, settings, game page and gameplay. Confirm
   the Library card and Zip's featured slide open normally.
2. **Quick Play and start.** Start Easy, then another measured tier. Confirm the
   shared header shows `Zip` with `Quick Play · <difficulty>`, the timer when
   Show timer is on, and no old `.zip-stats` cards. The top bar has Back, Auto
   solve (test mode), Reset, Share and Pause. Confirm the board fits without page
   scrolling at phone portrait, phone landscape and desktop, including a tall
   4 × 10 resumable board.
3. **Board controls.** Use arrow keys, drag and tap.
   Confirm normal extension, exact-route dragging, tap-to-jump on an earlier
   cell, wall blocking, checkpoint order, Undo, Backspace/Delete and R-to-Reset
   confirmation. Confirm the line draws over the board, checkpoint styling and
   wall rendering match the previous Zip.
4. **Pause and Resume.** Use Hint, then Pause during the seven-second cooldown.
   Confirm the board is hidden behind the platform pause presentation, active
   time and the cooldown stop, and Resume continues the same attempt with the
   same remaining cooldown. Confirm the run remains in Continue after leaving.
5. **Hint, result and New game.** Press Hint and confirm it advances one cell (or
   rewinds an off-flow line), shows the cooldown fill and disabled state, and
   records hints used. Complete the board and confirm the shared result sheet
   shows `Path complete!`, time, Hints/Undos metrics, the personal-best
   comparison and New game / Back to menu / Leaderboard actions. Confirm Auto
   Solve in test mode completes the board and opens the same result lifecycle,
   and New game starts a fresh board at the same measured tier.
6. **Share and Play a seed.** Share a generated board, copy the `AVS1` code, and
   open `/games/zip/seed?code=…`. Confirm the prepared board shows the measured
   difficulty, Start opens the same board, and the receiver's Hints/Show timer
   settings are used. Confirm invalid, wrong-game and unsupported-version codes
   report an error and offer Retry where appropriate.
7. **Leaderboards and History.** Complete a run with and without hints and leave
   to the menu to sync. Confirm the measured-tier board shows the time and a
   **Hints used: N** annotation only for the hinted row, with the usual seed
   chip and Play this board action. Open History and a historical Zip save and
   confirm the board, title, difficulty and result details remain usable.
8. **Game settings and offline.** Change Hints and Show timer in Game settings;
   confirm a new attempt captures them, an existing attempt keeps its captured
   values and the runtime hides the Hint control/timer accordingly. Open an
   installed Zip package offline, resume a saved line, and confirm it still
   plays and syncs after reconnecting.
