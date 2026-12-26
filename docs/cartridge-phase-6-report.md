# Cartridge migration Phase 6 report

Status: **implemented locally on branch `agent/cartridge-phase6`; awaiting
product-owner preview, review and approval; not pushed or merged; Phase 7 not
started.** The implementation is based on `main` at `7706b70` (the Phase 5
merge, PR #110). Phase 5 (Nonograms) is approved and merged. The product owner
authorized the Phase 6 2048 migration on 2026-12-26. No platform–game contract
change was approved or made. Automated results, package details, preview probes
and known verification gaps are recorded in the
[Phase 6 verification record](cartridge-phase-6-verification.md).

## Authorization and baseline

- The required documents were read before implementation: `AGENTS.md`,
  `AGENTS.local.md`, the migration specification, the cartridge contract, the
  deferred-work record, the new-game rules, the testing guide, the architecture
  document and the Phase 4 and Phase 5 reports and verification records.
- Phase 5 was verified as merged into `main` before branching. The branch starts
  from `7706b70` (PR #110).
- 2048 uses the approved v2 runtime contract: v2 modes, `prepared` seed-review
  handoff, manifest presentation facts, `GameDefinition` leaderboard result and
  extra-result hooks, standard controls, the shared gameplay header/page shell
  and the shared guide-demo runtime. No runtime mode, protocol message,
  presentation-fact shape, manifest-schema version or executable game-contract
  field was added.
- The browser no longer imports 2048's game definition or legacy player.
  `apps/server/src/cartridge-adapters.ts` is the only platform import of the
  2048 package, matching Sokoban, Sudoku and Nonograms.

## What Phase 6 delivered

### Isolated runtime and lifecycle

- 2048 now runs in `packages/game-2048/runtime/` as a self-contained package
  with the main entry, bundle styles and package version 2. The package declares
  `gameplay`, `review`, `seed-review` and `guide-demo` modes. Its generation is
  synchronous and deterministic, so no worker is declared.
- The runtime renders the shared `GameplayHeader` and `cds-gameplay-page` shell.
  The header shows `2048` as the primary heading, `Quick Play · Classic` or
  `Daily challenge · Classic` as the context line, and the current score. 2048
  keeps its documented no-timer display; the timer-less shared header does not
  reserve an empty stats column. The legacy Score/Best cards are replaced by the
  shared header. The result sheet and leaderboard still provide personal-best
  comparison.
- The runtime owns the board, tile ids, slide/spawn/pop motion, swipe/pointer
  input, arrow/WASD keyboard input, focus, score, goal badge and guide demo.
  Keyboard focus is restored after resume. Tile values, slide order, merge
  timing, spawn delay and reduced-motion/reader behavior are preserved.
- The platform owns the top bar, Pause/Resume, Auto Solve visibility, the result
  sheet, navigation and all dialogs. Pause hides the board and stops active
  time and tile motion; Resume continues the same attempt, score and board.
  Auto Solve is available only with the test-environment identity and completes
  the attempt through the normal result lifecycle.
- Reaching 2048 remains a milestone: the runtime records the active time,
  suspends play for the shared celebration and then continues. It never opens
  the result sheet. Game over remains the completed attempt; the board stays
  rendered in place with real disabled semantics while the result sheet is open.
  The goal badge and the Time to 2048 result remain distinct from completion.
- New game asks the runtime for a fresh internal seed and a new level through
  the existing `newGame` protocol path. The result sheet's New game, Back to
  menu and Leaderboard actions remain platform-owned.

### Saves, historical levels and compatibility

- 2048's save format 1, ruleset 1, generator version 1, level IDs, title
  `Classic`, difficulty `Classic`, start board, move log, score, elapsed time and
  `reached2048At` field are unchanged. Historical saves restore through the same
  schema and replay validation.
- The runtime reconstructs tile ids and the generator position by replaying the
  saved move log from the level seed. Server validation still replays the moves
  and rejects mismatched boards, scores, milestones and non-terminal completion.
- The Quick Play level still uses the existing generated-level descriptor and
  server `quickPlay`/level reconstruction. Internal seed generation, seed data,
  generator versioning, deterministic replay, Quick Play and Challenge support
  are preserved. The Quick Play descriptor and `describe` hook were not removed.
- The legacy browser files (`apps/web/src/Twenty48.tsx`,
  `Twenty48Board.tsx`, `Twenty48Guide.tsx`, `twenty48-web.tsx`,
  `twenty48.css`), platform 2048 theme block, guide demo CSS and 2048-specific
  messages were removed. The architecture boundary list now records only the
  server adapter for 2048 and classifies its runtime CSS under the game package.
- Existing 2048 downloads migrate to the packaged cartridge through the shared
  service-worker legacy-cache path on the next online check. The old cache is
  removed only after the package is stored; saves live separately and are
  preserved. The packaged runtime is cached for offline play and restores.

### Seed removal and platform changes

2048 declares `seedSharing: false` and `playSeed: false`. The approved product
requirement removes all user-facing seed sharing from 2048:

- The game menu has no Play a seed action; the 2048 `/seed` route is not
  rendered.
- There is no Share control, seed chip, seed-code copy/display action or
  leaderboard exact-board replay for generated runs.
- 2048 no longer offers a History destination. Removing the menu action makes
  the shared History route unavailable without a contract change; completed
  saves remain available through Continue and their results remain on the
  leaderboards.
- The legacy `2048-V…` seed-code helpers and their tests were removed; the guide
  no longer mentions Play a seed.
- Internal deterministic generation, save replay, server validation, challenge
  behavior, Quick Play descriptors and stored seed data remain.

Three platform-internal changes were required to enforce that behavior using the
existing manifest and level data:

1. **Manifest `seedSharing` gating.** The manifest capability is now passed to
   the server `ServerGame` and browser `WebGame`. When it is false, leaderboard
   standings, records, board windows and result contexts omit seed codes and
   generated-level exact-board replay, and the shared leaderboard UI omits the
   corresponding controls. Stored seed data, internal result keys,
   per-challenge identities and existing database rows are preserved. Games
   with the capability (Sudoku, Nonograms, Zip, Minesweeper, Sokoban) are
   unchanged. This uses the already-declared capability and adds no manifest,
   protocol or executable-game-contract field.
2. **Manifest-declared History support.** Runtime games now derive the History
   destination from the presence of the `history` manifest menu action instead
   of enabling it unconditionally. 2048 omits that action, so its menu and route
   are gone without a game-id branch, schema change or contract change. The
   other runtime games keep their existing History action and behavior.
3. **Challenge level seed delivery.** Daily Challenge slot level views now
   include the stored seed and generator version through the existing optional
   `GameLevel` fields. A deterministic generator such as 2048 needs the seed to
   reproduce ongoing tile spawns during a challenge, while the platform keeps
   its own copy for validation. The stored seed was already available through
   the generic published-level endpoint; the challenge payload now carries it to
   the started runtime. Challenge standings still expose no seed code or
   exact-board replay. This is a platform delivery change using existing data,
   not a schema or contract change.

The shared `GameplayHeader`, `cds-gameplay-page` page shell, standard control
variants, reduced-motion/reader conventions and result sheet already met the
2048 needs. **No shared design-system change was required.**

### Leaderboards, milestones and Daily Challenges

- The Classic **Score** (higher is better, `score`) and **Time to 2048** (lower
  is better, `ms`) boards, labels, keys and no-cooldown behavior are unchanged.
- The time result posts when the first 2048 is recorded, while the attempt is
  unfinished. The score result posts only when the run completes. Both use the
  existing game-defined `result` and `extraResults` hooks.
- New completion presentation facts `Reached` (token `2048`, only when reached)
  and `Moves` (number) are declared and sent separately from the save for
  shared leaderboard tags. Historical rows without facts retain their stored
  shape.
- 2048 remains challenge-capable. The existing scheduler and generic challenge
  routes are unchanged; the started challenge level now carries the seed and
  generator version needed by the deterministic runtime. The 2048 challenge
  score and the normal Classic score result continue to use the platform's
  score unit. The platform's generic closed-day **Replay** from the Challenges
  screen remains available as Daily Challenge functionality; it is not the
  removed 2048 seed-sharing surface, leaderboard exact-board replay, or a seed
  entry. Removing that generic challenge replay for 2048 would be a separate
  Challenge-surface decision.
- The game still opts out of the 30-day per-puzzle cooldown; migration 029
  remains effective and migration 034 continues to backfill the Time to 2048
  board.

## Compatibility and presentation notes

- The legacy per-run History detail is gone with the removed 2048 History
  destination; completed saves remain in Continue and their results remain on
  the leaderboards. The shared History feature itself is unchanged for the other
  games.
- The gameplay header replaces the legacy Score/Best cards with the shared
  current-score header. Personal best remains in the result comparison and
  leaderboard. No timer display was added; active time remains recorded and
  pause-aware.
- The light and dark game surfaces are restored to the current-release game-page
  colours (`#f3e7c8` and `#1f1710`). The manifest surface token now carries those
  colours, matching the earlier runtime migrations' use of the manifest surface
  as the game page background.
- Empty/nonexistent seed routes fall through to the existing app fallback; no
  Play Seed UI, seed input or preview is rendered for 2048.
- A test-environment Auto Solve completes with a deterministic legal direction
  cycle. It is not a 2048 solver strategy and does not intentionally reach 2048;
  the milestone flow is verified separately through a seeded near-goal save and
  a real 1024 + 1024 merge.
- No new audio, visuals, settings, hints, Reset, Share, packs or unrelated
  platform features were added.

## Contract governance and verification

- No contract change was proposed or made. Manifest schema version 2, runtime
  contract version 2, package format version 1 and the executable game contract
  are unchanged. 2048's package version advances to 2 for the existing
  prepared-level handoff; runtime packages built for package version 1 remain
  compatible with the host.
- The engine remains authoritative: the runtime produces a legal move log and
  the server still replays it against the internal seed and the published level.
  No game-id exception was added to generic platform infrastructure.

Required checks, focused smokes, full browser suite, package details and preview
probes are recorded in the
[Phase 6 verification record](cartridge-phase-6-verification.md).

## Preview and manual acceptance checklist

The preview runs from this worktree against the production build, a disposable
test database and the configured public HTTPS test origin (reachable over the
LAN through the same relay pattern as Phases 2–5) with `TEST_ENVIRONMENT=true`
and `TEST_ENVIRONMENT_ALLOW_LAN=true`; the address is shared in the handoff
message and is not committed. The preview auto-signs a test user. Use
`/games/2048` for the scenarios below. For the milestone scenario, the
repository's deterministic fixture (`tests/2048-goal-run.mjs`, seed `plan-1`,
987-prefix moves) is used by the automated smoke; a manual preview can use a
real run to 2048 or that test fixture. The shipping UI deliberately has no seed
entry.

1. **Library and menu.** Open the Library and 2048. Confirm the menu shows Quick
   Play (Start puzzle), Leaderboards and How to play. Confirm there is no Play a
   seed, Packs, History or Game settings entry. Confirm the 2048 theme applies to
   the menu, game page and gameplay and that the light game background matches
   the current release (`#f3e7c8`). Confirm the Library card opens normally.
2. **Quick Play and start.** Start a Quick Play run. Confirm the shared header
   shows `2048` with `Quick Play · Classic` and a current score, no separate
   Score/Best cards, no timer display and no Hint, Reset or Share controls. The
   top bar has Back, Auto solve (test mode) and Pause. Confirm the board fits
   without page scrolling at phone portrait, phone landscape and desktop.
3. **Controls.** Use arrow keys and W A S D to move, then swipe on the board and
   confirm the same movement. Confirm the board stays focused for keyboard play,
   a new tile appears after each changed move, tiles slide, merge only when they
   meet, the merged tile pops, and the score updates. Confirm reduced motion
   removes motion and reader mode keeps values legible.
4. **Pause and Resume.** Pause. Confirm the board is hidden behind the platform
   pause presentation, active time stops, and Resume continues the same board
   and score. Confirm the run remains in Continue after leaving.
5. **Milestone.** Reach 2048 (or resume the deterministic near-goal fixture).
   Confirm the shared celebration appears while play is suspended, the result
   sheet does not open, the goal badge records the time, and a further move
   continues the same attempt. Confirm restoring the save does not replay the
   celebration. Confirm the **Time to 2048** board already has the result while
   the run is unfinished.
6. **Game over and result.** Fill the board with no legal moves (or use Auto
   solve in test mode). Confirm the shared result sheet shows Game over, the
   final score and Time/Highest tile/Moves metrics, with no game-specific panel.
   Confirm New game, Back to menu and Leaderboard actions. Confirm the board and
   controls remain rendered in place but inactive.
7. **Leaderboards.** Complete a score run and leave to the menu to sync. Confirm
   the **Score** and **Time to 2048** boards show the results, labels and values.
   Confirm no seed chip or Play this board action appears on 2048 rows, and the
   menu offers no History destination.
8. **Daily Challenge.** With 2048 selected for a test-mode Daily Challenge,
   start it, play it and confirm the challenge level, Pause/Resume, Auto Solve,
   result sheet and challenge standings. A milestone still posts to the Classic
   time board.
9. **Saves and offline.** Make a move, reload and resume the exact board, score,
   moves and elapsed time. Open the downloaded package online, go offline and
   reopen the Library and 2048; confirm Quick Play, guide, resume, Auto Solve and
   queued sync work. Confirm an old `aviarium-game-2048` download moves to the
   package on the next online check and saves remain.
10. **Guide and localization.** Open How to play in English and Dutch. Confirm
    the guide has no seed-sharing text, the goal demo uses the isolated runtime,
    moves with the real board, reports merges and resets, and auto-sizes without
    a nested scroll. Check Game menu and result-sheet localization.
11. **Regression sanity.** Open Sudoku, Nonograms, Sokoban, Zip and Minesweeper
    and confirm their shared controls, leaderboards, saves and menus remain
    functional. Confirm 2048 has transitioned and Zip/Minesweeper remain on
    their legacy surfaces. Confirm no beta status or unrelated leaderboard data
    changed.

## Remaining work

- Phase 6 awaits product-owner preview, review and approval; it is not pushed or
  merged.
- Phase 7 (Zip) and Phase 8 (Minesweeper), then Phase 9 cleanup and final
  enforcement, have not started and must not start without explicit approval.
