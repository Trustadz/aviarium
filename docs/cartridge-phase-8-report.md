# Cartridge migration Phase 8 report

Status: **implemented locally on branch `agent/cartridge-phase8`; awaiting
product-owner preview, review and approval; not pushed or merged.** The branch
is based on `main` at `505e99d` (Phase 7 merged through PR #115 on 2026-12-27;
Phases 1–7 and the platform-owned strategic hint panel are complete and
merged). The product owner authorized the Phase 8 Minesweeper migration on
2026-12-27 and approved publishing its preview on `aviarium-test`. No
platform–game contract change was approved or made. Automated results, package
details, preview probes and known verification gaps are recorded in the
[Phase 8 verification record](cartridge-phase-8-verification.md).

## Authorization and baseline

- The required documents were read before implementation: `AGENTS.md`,
  `AGENTS.local.md`, the migration specification, the cartridge contract, the
  deferred-work record, the new-game rules, the testing guide, the architecture
  document and the Phase 5 and Phase 6 reports and verification records.
- The branch started from `main` at `505e99d` (Phases 1–7 and the
  platform-owned strategic hint panel merged, including Zip's Phase 7
  migration). The product owner separately requested and authorized
  Minesweeper.
- Minesweeper uses the approved v3 runtime contract: v3 modes, the prepared
  seed-review handoff, manifest presentation facts, the executable
  `GameDefinition`, standard controls, the shared gameplay header/page shell and
  the shared guide-demo runtime. No runtime mode, protocol message,
  presentation-fact shape, manifest-schema version or executable game-contract
  field was added.
- The browser no longer imports Minesweeper's game definition or legacy player.
  `apps/server/src/cartridge-adapters.ts` is the only platform import of the
  Minesweeper package, matching the other migrated games.

## What Phase 8 delivered

### Isolated runtime and lifecycle

- Minesweeper now runs in `packages/game-minesweeper/runtime/` as a
  self-contained package with the main entry, bundle styles and package version
  2. The package declares `gameplay`, `review`, `seed-review` and `guide-demo`
  modes. Its generation is synchronous and deterministic, so no worker is
  declared.
- The runtime renders the shared `GameplayHeader` and `cds-gameplay-page`
  shell. The header shows **Minesweeper** as the primary heading,
  `Quick Play · Easy` or `Daily challenge · Easy` as the context line, Time in
  the shared timer slot and the remaining mine count in the shared score slot
  with the game's **Mines** label. The legacy heading cards, navigation bar,
  pause panel, Reset control and Auto Solve button are replaced by the platform
  top bar and shared result sheet.
- The runtime owns the board, mine and flag rendering, first-click relocation,
  flood reveal, chording, flag mode, long-press and right-click flagging,
  keyboard cursor and shortcuts, the Fit/Comfortable board sizing, the
  overview/minimap and auto-pan, the guide demonstration, and the light, dark
  and reader treatment. Existing cells, numbers, icons, colours, motion and
  reduced-motion behavior are preserved.
- The platform owns Back, Pause/Resume, Share, test-environment Auto Solve, the
  paused presentation, dialogs, result sheet and navigation. Pause hides the
  board and stops active time; Resume continues the same attempt. Platform
  visibility pause and the preserved desktop window-blur pause both freeze the
  timer. A pointer click on platform chrome cannot cause a false blur pause: the
  runtime defers the blur pause briefly and cancels it when the platform sends a
  pause, share, Auto Solve or leave command.
- Test-environment Auto Solve completes the current board through the normal
  winning save and result path. A loss finishes the attempt as the existing
  unranked, non-resumable `lives: 0` result and opens the shared result sheet
  without a leaderboard action.
- The result sheet's New game action asks the runtime for a fresh seed at the
  same difficulty and opens a new attempt through the existing `newGame`
  protocol path. Minesweeper has no Reset; the top bar, game UI and keyboard
  expose no reset action.

### Saves, historical levels and compatibility

- The save schema, save format 2, ruleset 1, generator version 3, level IDs,
  titles, mine-layout content and move encoding are unchanged. Historical saves
  restore through the same schema and the server still replays the move log and
  rejects forged boards, snapshots and finish states.
- Seeds, first-click relocation, difficulty rating, Quick Play descriptors,
  deterministic replay, Quick Play and Challenge support are preserved.
- Newly prepared runtime levels are materialized with the actual measured board
  band, matching the server's generated-level identity. This preserves board
  keys, saves and validation for pool, shared and fresh Quick Play seeds.
- Historical saves keep their stored state. The new completion presentation
  fact is sent separately from the game save; saves and leaderboard rows without
  it remain readable and retain their stored shape.

### Seeds, Share and Play Seed

- Share produces the platform's `AVS1.` seed code with the game, generator
  version, raw seed and `difficulty` board value; the leaderboard seed chip and
  exact-board Play action continue to use the existing seed-sharing capability.
- Play Seed uses the platform-owned preparation screen. The runtime interprets
  the code, validates its game, version and options, and returns the prepared
  level. The platform screen shows the game and prepared board difficulty and
  starts only after preparation; as with every migrated game, it does not expose
  a board/option editor, and sender options are ignored.
- Quick Play and Play Seed keep the rated seed pool. The generic build metadata
  now exposes each pool game's rating tiers and tier key. The platform Quick Play
  menu warms the tier lists, selects an approved seed when one is available,
  passes it to the runtime through the existing seed-review input and reports
  the play. Play Seed reports shared plays through the same pool helpers. If no
  approved seed is reachable, the runtime generates a fresh tier-prefixed seed
  and tries a few deterministically selected candidates, keeping the closest
  measured band when needed. No game-specific pool code or route was added.

### Leaderboards, milestones and Daily Challenges

- The five `quick:<difficulty>` boards, time result, lower-is-better ordering,
  seed chip, exact-board replay and per-puzzle cooldown behavior are unchanged.
- The previous legacy game-owned leaderboard tag is replaced by the declared
  `Flags` completion fact. New winning results carry the placed flag count
  separately from the save, and shared leaderboard rows render `Flags: N`.
  Historical rows without the fact keep their stored shape.
- Minesweeper remains challenge-capable with the existing difficulty option
  group and default Medium challenge. Challenge start, result validation,
  ranking and closed-day semantics use the existing generic routes. Its beta
  status is unchanged.

### Removal of the legacy browser integration

- Removed `apps/web/src/Minesweeper.tsx`, `MinesweeperBoard.tsx`,
  `MinesweeperGuide.tsx`, `MinesweeperMinimap.tsx`, `minesweeper-web.tsx` and
  `minesweeper.css`; the gameplay, board, minimap, guide demo and CSS now live
  under `packages/game-minesweeper/runtime/`.
- Removed Minesweeper from `apps/web/src/cartridge-definitions.ts` and the
  legacy adapter map in `apps/web/src/registry.ts`, and removed the now-unused
  compact legacy share prop from `apps/web/src/main.tsx`. Reduced the architecture
  boundary list to the server adapter, updated the frozen repository snapshot and
  removed the now-stale `main.tsx` game-id branch exception.
- Removed the platform Minesweeper theme, compact-share and page-lock CSS blocks
  and the game-only platform message keys. The generated manifest registry and
  platform theme CSS now include Minesweeper from its manifest.
- An existing Minesweeper download moves to the packaged cartridge through the
  shared service-worker legacy-cache path on the next online check. Saves live
  separately and are preserved.

## Platform changes and compatibility notes

Minesweeper uses the generic runtime seed-pool selection and reporting path
introduced with Phase 7: generated game metadata exposes its declared ordered
rating tiers, and the shared Quick Play and Play Seed screens warm, select and
report pool seeds through the existing runtime preparation input. The platform
change for this migration is limited to removing the last compact-share game-id
branch and its frozen exception; no contract field and no new pool helper were
added. The runtime's window-blur pause uses the existing
`controlRequest('pause')` route; the short deferral prevents platform top-bar
clicks from racing the real window-blur pause.

Presentation notes:

- The shared gameplay header replaces the legacy heading and score cards. Time
  remains the visible timer and Mines left uses the shared score slot with the
  game's label. The shared top bar and platform paused state replace the legacy
  navigation and pause panel.
- The leaderboard annotation changes from the legacy "No flags"/"N flags" tag
  to the declared `Flags: N` fact. History uses the shared elapsed-time detail
  instead of the legacy "Cleared in" prefix.
- The manifest surface token carries the legacy game-page colours (`#f4edf7`
  and `#20172a`) so the play surface and game page keep their existing
  light/dark backgrounds. Shared cards on that game theme use the same surface
  token, matching the Phase 6 treatment.
- The Quick Play form, Play Seed intake and share presentation use the shared
  platform surfaces. Mine count, flag mode, Fit board, the overview/minimap,
  board colours, guide content and the game-specific guide example are unchanged.
- No new audio, visuals, settings, hints, Reset, packs or unrelated platform
  features were added.

## Contract governance and verification

- No contract change was proposed or made. Manifest schema version 2, runtime
  contract version 3 with supported versions [3], package format version 1 and
  the executable game contract are unchanged. Minesweeper's package version
  advances from 1 to 2 for the packaged runtime.
- The engine remains authoritative: the runtime produces a legal move log and
  the server still replays it against the internal seed and the published level.
  No game-id exception was added to generic platform infrastructure.
- Required checks, focused smokes, the full browser suite, package details and
  preview probes are recorded in the
  [Phase 8 verification record](cartridge-phase-8-verification.md).

## Preview and manual acceptance checklist

The preview runs from this worktree against the production build and a
disposable test database at the configured public HTTPS test origin
(`aviarium-test`), because cartridge packages require a secure context. The
preview URL is shared in the handoff message and is not committed. It uses
`TEST_ENVIRONMENT=true`, `TEST_ENVIRONMENT_ALLOW_LAN=true`, `LOGIN_ENABLED=false`
and a test-mode user; no production data is used.

Owner-facing acceptance checklist:

1. **Library and game menu.** With beta games shown, open Minesweeper. Confirm
   the menu has Continue when applicable, Quick Play with remembered difficulty,
   Play a seed, Leaderboards, History and How to play, and no Packs. Confirm the
   Beta badge remains and the menu title/mascot and theme are unchanged.
2. **Quick Play and shared header.** Start an Easy board, then a wider board.
   Confirm the shared header shows Minesweeper, the mode/difficulty context,
   Time and the remaining mine count; the top bar has Back, Auto Solve in test
   mode, Share and Pause/Resume; and there is no Reset control. Check light,
   dark and reader modes.
3. **Board and controls.** Reveal a first square and confirm the safe 3 × 3
   opening; flag with right-click, long-press and Flag mode; chord a revealed
   number; use the arrow cursor, Space/Enter, F and C keys; confirm the mine
   counter can go negative with extra flags. On Extreme or Genius, confirm
   comfortable cells, pannable board, Fit board and the overview/minimap, and
   that the view auto-pans to an action near the edge.
4. **Pause, Resume and pause-aware time.** Pause from the top bar, confirm the
   board is hidden behind the platform paused state, wait, then Resume; the
   timer continues from the paused value. Hide the tab and return to confirm the
   per-visibility pause; unfocus the window and confirm the window-blur pause.
   Close and reopen the preview to confirm the attempt restores with its flags,
   board and elapsed time.
5. **Share and Play Seed.** Use Share and confirm an `AVS1.` code appears.
   Open that code through Play a seed in another session/account, confirm the
   screen prepares and shows the board difficulty, and start it. Confirm there
   is no board or option editor in the intake screen.
6. **Auto Solve and completion.** In test mode press Auto Solve on a fresh board
   and on a board with a first reveal and a flag. Confirm a completed winning
   save, the Board cleared! result sheet, the time result on the matching
   difficulty board, the seed chip/exact-board replay and the `Flags: N`
   annotation. When the result sheet is open, confirm the board and game
   controls remain rendered but inactive.
7. **Loss behavior.** Reveal a mine. Confirm the board reveals the mines, the
   run opens Mine hit! as an unranked game over with no Leaderboard action, and
   the attempt is absent from Continue and History and does not post a board
   result.
8. **Leaderboards and History.** Confirm the five difficulty boards, seed
   chips, exact-board Play action, result comparison and the `Flags: N`
   presentation. Confirm a winning run appears in History and a loss does not.
   Confirm historical rows without the new fact still render.
9. **Daily Challenge.** In test mode, open a Minesweeper Daily Challenge (beta
   games are included in test mode), Pause/Resume, play to a win through Auto
   Solve or normal play, and confirm it completes and ranks on the challenge and
   matching difficulty board. Confirm a loss closes without a result.
10. **Guide and localization.** Open How to play online and offline. Confirm the
    written guide renders without starting the runtime and the 6 × 6 example
    runs in the isolated guide frame with reveal, flag, chord and Reset example.
    Check the Dutch copy and reader mode.
11. **Seed pool and offline package.** Check the admin Seed pools panel lists
    Minesweeper with all five tiers, request a fill and confirm counts rise.
    Start Quick Play and confirm its seed appears in the pool. Install from the
    browser, close the app and reopen it offline; confirm the board and save
    restore and Share/Play Seed remain available. Confirm an existing Minesweeper
    legacy download moves to the packaged cartridge on the next online check.
12. **Regression and boundaries.** Confirm Zip remains on its legacy adapter,
    the other runtime games still open and play, no beta/stable status changed,
    no leaderboard was wiped, and the legacy Minesweeper browser files are
    absent.

## Remaining work

- Phase 8 awaits product-owner preview, review and approval; it is not pushed or
  merged.
- Phase 9 cleanup and final enforcement remains outstanding and is not started by
  this branch.
