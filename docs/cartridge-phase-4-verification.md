# Cartridge migration Phase 4 verification

Status: Phase 4 is approved by the product owner (2026-12-23) after confirming
that historical Sudoku saves and previously shared seed codes remain compatible,
with dedicated automated coverage and final verification. Phase 4 was merged
into `main` through PR #108. The implementation was delivered on branch
`agent/cartridge-phase4`, based on `main` at `396014d` (the Phase 3 merge).
Phase 5 has not started. The product owner rejected the earlier carousel
prototype; it was removed. The simplified hint panel and game-owned hint
persistence are approved.

## Environment

- Linux development VM, Node v24.22.3, npm 11.19.1.
- Google Chrome 159.0.8154.107, headless for automated runs.
- PostgreSQL 15.20 disposable container at `127.0.0.1:55432`, separate
  databases per test.
- Production build from this worktree: `dist/web`, `dist/apps/server` and
  `dist/cartridges`.

## Commands and results

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed, no diagnostics. |
| `npm test` | 384 tests passed, 0 failed. |
| `npm run cartridges:generate` | Passed: generated registry, game metadata and runtime theme CSS written. |
| `npm run cartridges:check` | Passed: generated registry current for all six games. |
| `npm run build` | Passed: cartridge check/build, Vite production build and server TypeScript build. |
| `npm run architecture:check` | Passed: 267 files, 1,251 imports. |
| `npm run changelog:check` | Passed: 36 fragments valid. |
| `npm run test:browser` | Full suite passed. |

The final browser suite ran with
`AVIARIUM_BROWSER_TEST_DATABASE_URL` pointing at the disposable PostgreSQL
server, Playwright Chromium, and a DejaVu Sans fontconfig fallback matching the
GitHub Actions runner. The focused Sudoku smoke was also run with the locally
installed Google Chrome/Noto fallback. The suite creates and drops its own
databases. The final run covered pack migration, OIDC, localization, beta
test-environment, app smoke, leaderboards, challenges, platform fixture,
Sokoban, Sudoku, shared gameplay presentation, isolation and cartridge-runtime
checks. The Sudoku/Sokoban/localization/challenge checks were also run
individually while iterating. The refinement coverage includes simplified
revealed-stage navigation, hidden end-stage arrows, swipe/keyboard navigation,
hint-button open/closed states and cooldown fill, circular cooldown ring,
stable layout, notes and target readability, 200% content scrolling,
pause-aware cooldown, hint persistence across full close/offline resume, Play
Seed automatic
preparation/re-preparation/failure-retry/receiver settings, per-game settings
persistence/capture/resume, pack/Challenge overrides, dependent Quick Play
choice filtering and saved-selection resolution, guide auto-size, shared menu
icons, challenge Back, game-menu Back hit priority, Share modal backdrop/focus,
completed-game inactive controls, reduced-motion/reader behavior, and the
absence of invented Sokoban settings.

## Compatibility confirmation (2026-12-23)

- **Historical Sudoku saves.** A Phase 3 save shape — format 1 with no
  `hintState` or `hintCooldownPausedAt` — parses and prepares through the normal
  save path. `packages/sudoku/src/runtime-helpers.test.ts` loads a
  pre-hint-state save, retains its board, `hintsUsed` and `hintCooldownUntil`,
  and returns no hint state. `packages/sudoku/src/hint-state.test.ts` separately
  confirms that saves without hint state remain valid and restore no invented
  hint; the older minimal-save schema test also remains. `aids` continue to be
  resolved from the attempt's current preferences. Loading a historical save
  does not invent or rewrite hint state.
- **Previously shared seed codes.** The shared `AVS1.` payload and supported
  Quick Play seed version 2 are unchanged. Fixed pre-Phase-4 Classic and Mini
  payloads in `packages/sudoku/src/runtime-helpers.test.ts` parse to their
  original descriptors and regenerate the same historical grid and quick-play
  ID. `tests/sudoku-smoke.mjs` opens a fixed previously shared Classic code via
  the platform Play Seed screen and verifies its exact board. Existing coverage
  confirms that sender options still do not alter a receiver's attempt.
  Version 1 remains unsupported as before; no previously supported version was
  dropped.
- **Final verification.** `npm run typecheck`, `npm test` (384 tests), `npm run
  build`, `npm run cartridges:check`, `npm run architecture:check` (267 files,
  1,251 imports), `npm run changelog:check` (36 fragments) and the full browser
  suite passed. Final package and preview details are in the sections below.

## Focused evidence

### Isolated Sudoku runtime and legacy removal

- `packages/sudoku/cartridge.manifest.json` declares the runtime entry, worker,
  styles, modes and package version 2. `packages/sudoku/runtime/` contains the
  entry, gameplay, shared-hint usage, guide demos, completion feedback and CSS.
- `packages/cartridge-sdk/src/architecture-config.ts` and its frozen repository
  test reduce Sudoku to the server adapter, classify the runtime directory and
  require the manifest runtime styles. The legacy Sudoku browser files are gone
  from `apps/web`.
- The browser no longer imports Sudoku's game definition. `cartridge-definitions.ts`
  has four legacy games; Sudoku and Sokoban are runtime-only in the browser.

### Worker generation, seed review and sharing

- `packages/sudoku/src/runtime-helpers.test.ts` covers seed descriptor
  validation, unsupported versions, invalid options, Play Seed codes, share
  codes, old save reading and level/pack presentation helpers.
- `tests/sudoku-smoke.mjs` confirms Quick Play starts without a server
  `/api/games/sudoku/quick-play` request, runs in the runtime worker, and that
  Mini and Classic boards open through the platform shell.
- Play Seed rejects malformed, wrong-game, invalid-options and unsupported
  version codes; valid codes prepare without a board preview and restore the
  exact seed board. It now debounces the raw code, prepares automatically,
  remounts after repeated same-input changes, shows puzzle information, waits
  for Start, and reports bounded failures with retry. Share produces an `AVS1.`
  code that replays the same board. Sender options remain in the format for
  compatibility but the receiver uses its own current settings.

### Saves, hints and pause-aware cooldown

- `packages/sudoku/src/game.test.ts` and `runtime-helpers.test.ts` cover save
  schema compatibility, the optional `hintCooldownPausedAt` field, pause/resume
  cooldown arithmetic and completion fact emission.
- `packages/sudoku/src/game.test.ts` covers the game-configured per-stage
  cooldown durations with the 10-second defaults.
- `tests/sudoku-smoke.mjs` exercises the simplified shared strategic hint
  panel through all three stages: one container, title-row close, explanation,
  compact bottom navigation, hidden end-stage arrows without layout shift,
  independent stage cooldowns shown by the circular ring, pause freezing and
  resume, dismiss/reopen at the viewed stage, Escape closing only the panel,
  unrelated-move persistence, invalidation and resolution, a fresh hint after the
  cooldown, open-panel Hint glow/no-shake/no-progress feedback, closed-trigger
  cooldown fill, previous/forward, keyboard and simple horizontal swipe
  navigation restricted to revealed stages, stable navigation and board/control
  geometry, accounting, 200% content scrolling, both number layouts and the
  equal six-cell tool grid. It checks target background/outline readability
  over automatic and manual notes, the absence of visible countdown digits, and
  proves a swipe cannot unlock the next stage. A full app close/offline reopen
  restores the open and dismissed hint states, viewed stage, unlocked stages,
  usage and cooldown without bypass. `tests/smoke.mjs` repeats note/target
  readability in dark reader mode and reduced-motion stage/feedback behavior.
  Undo label is checked as `Undo`, not `Undo move`.
- `tests/smoke.mjs` covers the reader/reduced-motion hint feedback (no motion,
  retaining status feedback) and the panel fit at phone landscape width; the
  Sudoku smoke covers the 393×852 phone portrait layout.
- `packages/sudoku/src/completion.test.ts` covers the completion wave for both
  board sizes.

### Platform shell, result, packs and Daily Challenges

- `tests/sudoku-smoke.mjs` covers platform Reset confirmation, Pause/Resume
  hiding and restore, Auto Solve in test mode, the result sheet and standings,
  and Budgies pack progression unlocking the next stop.
- The browser suite's app smoke covers reader mode, dark mode, responsive
  layouts, guide examples, pack catalog/cache behavior, historical saves and
  offline resume with the new runtime frame.
- `tests/challenges-smoke.mjs` covers the Challenge start, Auto Solve, result
  sheet and closed seed replay with the runtime shell. `CartridgePlayer` passes
  Challenge rules into runtime preferences.
- `tests/leaderboards-smoke.mjs` covers the generic `Hints used` presentation
  fact on a leaderboard row and exact-board replay.
- `tests/oidc-smoke.mjs` covers the packaged Sudoku download lifecycle,
  offline assets, removal, expiry and the preserved initial launch behavior.
- `tests/localization-smoke.mjs` covers localized runtime labels, guide
  examples, hint controls and an offline language switch while resuming a saved
  game.

### Shared gameplay presentation (expanded Phase 4 scope)

- `packages/cartridge-design-system/src/header.test.ts` covers `m:ss` timer
  formatting, localized score formatting, the `GameplayHeader` export, the
  standard vocabulary (including the compatibility-only `Undo move` label) and
  the shared hint panel/trigger structure (stage, cooldown, optional action and
  no drag/used-counter chrome).
- `packages/cartridge-sdk/src/repository.test.ts` now requires every
  runtime-migrated gameplay package to render `GameplayHeader` and use the
  `cds-gameplay-page` shell. It also checks the shared CSS defines both.
- `tests/sudoku-smoke.mjs` checks the game-name heading, context subtitle,
  timer, filled primary number inputs, outlined tool controls, the shared
  `aria-pressed` active state on Notes, shared 12 px radii and 44 px minimum
  control height. At 393×852 it checks that the title is inset and the bottom
  Hint control stays above the cartridge edge.
- `tests/sokoban-smoke.mjs` checks the same header hierarchy and timer, the
  removal of the Time/Eggs home cards and old heading classes, filled primary
  D-pad inputs, outlined Undo, shared radii/minimum height and viewport fit. The
  Undo label is checked as `Undo`, not `Undo move`.
- `tests/cartridge-runtime-smoke.mjs` was updated for the new shared shell and
  checked English `Undo` and Dutch `Ongedaan maken`; `tests/localization-smoke.mjs`
  was updated to the game-name heading/context line and passed.
- The shared design-system README, cartridge architecture/contract,
  new-game requirements, testing guide and `AGENTS.md` carry the new
  presentation rules. The approved optional Quick Play dependency extension is
  the only manifest change; no runtime protocol, save format, seed format or
  executable game-contract change was introduced.

### Approved dependent Quick Play option extension

- `packages/cartridge-sdk/src/quick-play-options.test.ts` covers filtering,
  nearest-valid-lower resolution, stale values, no-dependency fields,
  self/unknown/invalid references, field cycles, unsatisfiable choices and
  inconsistent defaults. `manifest.test.ts` exercises the same rejection paths
  through `validateCartridgeManifest`.
- `tests/sudoku-smoke.mjs` verifies that Mini offers only Easy/Medium,
  Classic/Hard followed by Mini resolves to Medium, a previously saved
  Mini/Hard selection resolves on reload and is persisted, and a Mini/Hard Play
  Seed code is rejected. The existing runtime-helper and server challenge
  option tests still reject Mini/Hard generation combinations.
- `packages/cartridge-sdk/src/manifest.ts` carries the approved optional
  per-choice `requires` schema, `quick-play-options.ts` owns the generic
  validation/resolution helpers, `apps/web/src/GameQuickPlay.tsx` filters and
  resolves the form, and the Sudoku manifest declares the Mini dependency.
  Existing manifests without dependencies remain unrestricted.

### Refinement: settings, Play Seed, guides, menu and challenge Back

- `apps/web/src/game-settings.test.ts` covers per-game namespace precedence,
  legacy flat-key fallback, preservation of unrelated games and the
  captured-versus-historical attempt fallback. The Sudoku smoke checks the
  platform Game settings surface, persistence, removed Quick Play switches,
  resuming an attempt with its captured values, starting a new attempt with
  current values, and Play Seed receiver values. `tests/sokoban-smoke.mjs`
  verifies no Game settings destination is invented for a game that declares no
  settings.
- A Sudoku challenge is configured with mandatory `autoNotes: off`; the
  challenge smoke verifies the Auto notes button is absent despite the player's
  default. A Sudoku pack-puzzle unit test checks `hints: false` overrides a
  captured `hints: true` preference. Existing settings are stored with the
  attempt; no save-format change was needed.
- `tests/sudoku-smoke.mjs` covers automatic Play Seed preparation, no Load/board
  editor, same-input re-preparation, info, invalid/wrong-game/unsupported/
  unsupported-board messages, no attempt before Start, receiver settings,
  failure/retry after deleting the package while offline, and the exact
  restored board. `tests/smoke.mjs` covers offline preparation from the cached
  package. The same intake is checked for Sokoban and by the cartridge-runtime
  smoke.
- The Dutch localization smoke checks the held-number guide example and the
  main guide page for natural height and no nested scroll; the Sokoban smoke
  checks its own guide frame. The guide host measurement is platform-internal.
- The shared menu icon mapping and Game settings destination are covered by the
  main smoke; challenge review/replay Back is covered by the challenge smoke.
- Both the `apps/web` Game settings helper and `packages/game-sdk` preference
  schema are unit-tested. The runtime handshake test proves nested platform
  settings are filtered out before reaching a cartridge.

### Sokoban compatibility

- `tests/sokoban-smoke.mjs` passed with the shared design-system and platform
  changes. It covers the Sokoban runtime controls, seed replay, result and
  guide examples.
- `tests/cartridge-runtime-smoke.mjs` and `tests/cartridge-isolation.mjs`
  passed, including production non-exposure, worker generation, offline restore
  and sandbox/isolation probes.

The final simplified-hint/persistence full browser suite passed, including the
Sudoku, Sokoban, localization and cartridge-runtime smokes.

### 2026-12-23 interaction and lifecycle refinement

- **Hint button states and closed fill.** `tests/sudoku-smoke.mjs` verifies
  that an open-panel Hint press always glows the existing panel, never shakes
  and never advances, both while cooling and when the next stage is available.
  It checks the closed-trigger bottom fill and unchanged dimensions after
  dismissing stage one, closing the final revealed stage and resolving a hint.
  It verifies an unresolved hint reopens during cooldown, no-hint cooldown
  requests shake without a panel, and pause-aware cooldown accounting remains
  unchanged. The shared trigger unit test covers the fill percentage and its
  absence while the panel is open.
- **Simplified panel.** The Sudoku smoke checks one container, title-row
  lightbulb/technique/dedicated close, explanation priority, compact centred
  navigation, hidden previous/next arrows at the ends without layout shift,
  absence of the rejected carousel/padlock/resistance implementation, circular
  cooldown ring, free revealed-stage revisits via controls/swipe/keyboard,
  no hint consumption through swipes, stage-specific highlighting, unchanged
  board/control geometry and 200% text scrolling. `tests/smoke.mjs` checks
  reader/reduced-motion stage and feedback behavior; no Nonograms or Zip
  implementation was modified.
- **CI font/layout robustness.** The six secondary Sudoku controls now keep
  `Auto notes` on one line under the CI Chromium `DejaVu Sans` fallback. The
  tools use tighter horizontal padding and icon gap; the smoke separately
  asserts the one-line label and allows one CSS pixel of grid-geometry rounding.
  The focused Sudoku smoke reproduces and passes with Playwright Chromium plus
  DejaVu Sans, not only the locally installed Chrome/Noto fallback. The full
  browser suite also passed under that CI-style browser/font combination. A
  second CI run exposed a separate reset-test race: the check waited for any
  empty board cell rather than the specific cell just filled. The test now waits
  for that cell's empty state, removing the timing dependence. A third CI run
  exposed a share-focus assertion that read the active element before the
  deferred post-modal focus restoration frame; it now waits for the gameplay
  iframe. The digit-entry setup also polls the entered value before reset. A
  fourth CI run exposed an unrelated-move baseline read that still held the
  pre-pause cooldown deadline; it now waits for the post-resume checkpoint before
  comparing the deadline.

- **Hint persistence.** The Sudoku smoke closes the page completely, goes
  offline, reopens it and resumes the same attempt. It verifies the open panel,
  viewed stage, both unlocked stages, usage and remaining cooldown return; it
  then revisits a location stage without a new charge or cooldown reset,
  dismisses the panel, closes/reopens again and verifies the dismissed panel
  and its immediate reopening. `packages/sudoku/src/hint-state.test.ts` covers
  valid restore, open/dismissed/viewed state, historical saves without hint
  state, invalidated/completed run and invalid persisted data. The schema keeps
  the game save version 1 and adds an optional hint state; no separate hint
  store or new runtime protocol was added. The localization smoke opens a hint,
  switches to English and resumes the same attempt; the restored open panel is
  confirmed in English, then dismissed to expose the header and reopened.
- **Share modal and focus.** The Sudoku smoke verifies the native platform
  modal covers the viewport, has a visible backdrop, covers/inertizes the
  gameplay top bar, keeps/traps focus inside the dialog, closes on Escape,
  releases the top bar and returns focus to the gameplay frame. Reset uses the
  same platform modal and is checked in the Sudoku, Sokoban and
  cartridge-runtime smokes.
- **Completed-game layout and inactive controls.** Both the Sudoku and Sokoban
  smokes measure board and gameplay-control boxes before and after completion,
  assert the controls remain rendered in place, and assert every gameplay
  control is disabled while the board is non-actionable. This is cartridge-runtime
  behavior; the platform does not inspect cartridge DOM.
- **Game-menu Back priority.** Both migrated-game smokes check the whole Back
  hit area at mobile width, including decoration overlap, and keyboard focus.
- **Ownership.** Shared panel/navigation/stage motion/trigger and
  inactive-control presentation are in the design system; hint content,
  identity, validity, highlighting, cooldown policy, accounting and persistence
  remain game-owned; Share modal, menu Back priority and completion lifecycle
  remain platform-owned. No platform–game contract message was added. The
  2026-12-22 Quick Play dependency extension remains the only manifest-schema
  change.

## Performance record

Legacy Phase 3 Sudoku and the Phase 4 runtime were measured against their own
production builds with fresh Chromium contexts at 1280×900. Values are medians
of five interleaved runs for Quick Play Classic Medium; heap is Chromium's
`Runtime.getHeapUsage` after the board is visible. The VM load average was about
10 during the final run, so absolute times are higher than an earlier quieter
sample; the relative launch overhead remained roughly 0.3 s.

| Metric | Legacy | Runtime |
| --- | ---: | ---: |
| Cold: menu load to board | 982 ms | 1,331 ms |
| Cold: click to board | 124 ms | 459 ms |
| Warm: menu load to board | 844 ms | 1,181 ms |
| Warm: click to board | 120 ms | 452 ms |
| Heap after board, cold | 10.93 MB | 17.45 MB |
| Heap after board, warm | 17.15 MB | 9.29 MB |
| Sudoku lazy assets | 159,201 B | 587,331 B package |

The final simplified-hint/persistence Sudoku package generation is
`504bb1028cc90e37`: main module 419,673 B, worker 141,792 B, style 25,866 B,
total 587,331 B. The
legacy players relied on the platform shell's shared React and CSS. The shared
header/page/control, hint-panel, modal and lifecycle changes add markup and
CSS but no runtime protocol traffic. The timing/heap table above was measured
before the final refinement additions; those values remain historical rather
than a claim about the new package. The exact measurement method and
interpretation are in the [Phase 4 report](cartridge-phase-4-report.md#performance-measurements-against-the-phase-3-sudoku).

## Preview

A production-build, test-mode preview was started from this worktree on the
VM's loopback test port with a disposable `aviarium_phase4_preview` database.
`TEST_ENVIRONMENT=true`, `TEST_ENVIRONMENT_ALLOW_LAN=true`, `LOGIN_ENABLED=false`
and the configured public HTTPS test origin were used. `/health/ready` returned
`{"status":"ok"}` locally and over the HTTPS test route. The public package
metadata listed Sudoku and Sokoban packages; the final Sudoku generation is
`504bb1028cc90e37` (main 419,673 B, worker 141,792 B, style 25,866 B, total
587,331 B). It was stopped after the merge and cleanup; the preview address is
shared in the handoff message and is not committed here.

## Known verification gaps

- Automated browser checks are desktop Chromium against the production build.
  The product owner approved Phase 4 on 2026-12-23 after the manual preview and
  play-testing review; no Phase 4 Android/iOS installed-PWA pass is claimed here.
- BOOX expectations remain deferred by the owner from the earlier gate.
- No new Phase 5 work was started. The other four games remain on legacy browser
  adapters, and the final platform cleanup/enforcement remains scheduled for
  later phases.
- Previously downloaded runtime packages retain their older bundled header and
  controls until they are updated; the `Undo move` platform label is kept for
  that compatibility path. New packages use the shared header and `Undo`.
- Historical leaderboard rows without recorded presentation facts have no
  migrated hint tag. New results use the generic `Hints used` fact.
- Hint content, identity, viewed/revealed stages, panel open/dismissed state,
  usage and remaining cooldown are persisted in Sudoku's game-owned attempt save
  and survive full app close/offline restart. Historical saves without the
  optional hint state restore no hint and do not invent one. The final
  elimination stage keeps the existing explicit `Apply deduction` action (not
  automatic, not a stage progression). These compatibility decisions are
  reported for owner review.
- The runtime Back label is applied to the cartridge player used by Sudoku and
  Sokoban. Legacy challenge components in the other four games retain their
  existing labels until their own phases.
- Phase 4 is approved and merged. The rejected carousel prototype was removed; the
  simplified hint panel and game-owned hint persistence are the approved
  design.
- Game settings and the simplified Play Seed apply to the runtime-migrated
  Sudoku and Sokoban surfaces. The other four games retain their legacy Quick
  Play preference disclosures and legacy seed screen until their migrations.
- Offline playback of a pack cached by an older build requires an online pack
  refresh to receive the newly added server-materialized levels and board keys;
  legacy browser adapters keep their own computation until their phases.
