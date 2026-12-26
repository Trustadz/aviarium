# Cartridge migration Phase 5 verification

Status: **Phase 5 (Nonograms) was approved by the product owner and merged into
`main` through PR #110.** The body below is the pre-approval verification record;
references to the branch awaiting approval describe that earlier state. Phase 6
was subsequently authorized. Phases 1–4 are complete, approved and merged
(Phase 4 through PR #108). The branch is based
on `main` at `dd2bede` (after PR #109). Results in this record are from the
final runs on the branch head; the full browser-suite result and any remaining
gaps are recorded below.

The two approved contract extensions (beta declarations and conditional Quick
Play fields, approved 2026-12-23 and limited exclusively to those extensions) are
recorded in
[the decision record](cartridge-contract-proposal-beta-and-conditional-quick-play.md).
The implementation report and owner checklist are in
[the Phase 5 report](cartridge-phase-5-report.md).

## Environment

- Linux development VM, Node v24.22.3, npm 11.19.1 (same VM as the Phase 4
  verification).
- Automated browser runs use Playwright with the locally installed Google Chrome
  `159.0.8154.107` (`AVIARIUM_CHROMIUM=/usr/bin/google-chrome`); Playwright's
  bundled Chromium binary is not installed in this VM.
- Disposable PostgreSQL 15.20 container at `127.0.0.1:55432`; separate databases
  per suite.
- Production build from this worktree: `dist/web`, `dist/apps/server` and
  `dist/cartridges`.

## Commands and results

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed: no diagnostics. |
| `npm test` | 432 tests passed, 0 failed. |
| `npm run cartridges:generate` | Passed: generated registry, game metadata and runtime theme CSS written. |
| `npm run cartridges:check` | Passed: generated registry current for all six games. |
| `npm run build` | Passed (build16): cartridge check/build, Vite production build and server TypeScript build. |
| `npm run architecture:check` | Passed: 271 files and 1,244 imports. |
| `npm run changelog:check` | Passed: 37 fragments valid. |
| `npm run test:browser` | Passed (exit 0) on final build16 (same hint packages as build15: Nonograms generation `676369299f84ab9a`): pack migration, OIDC/downloads/local play/test environment, localization, beta defaults, `smoke.mjs`, leaderboards, challenges, platform fixture, Sokoban, Sudoku, `nonograms-smoke.mjs` (frozen open hints, evaluation-on-reopen, reset/completion clearing, ephemeral keep-open behavior), isolation and cartridge runtime test/production flows all passed. |
| Focused `tests/nonograms-smoke.mjs` | Passed standalone (exit 0) on build15 and in the final full suite on build16: all nine sections, the worker-blocked Quick Play fallback, bottom-aligned layout fit, library-card backdrop, no-Apply hints, frozen open hints under partial/wrong/unrelated/undo moves, Hint-while-open glow, pending close/reopen, resolved close/evaluation, reset/completion clearing, post-reset contradictory-mark evaluation into the conflict request, ephemeral keep-open behavior, and the final `Passed Nonograms smoke…` marker. |
| Focused `tests/sudoku-smoke.mjs` after hint interaction changes | Passed standalone (exit 0) on build15 and in the final full suite on build16: worker generation, controls, pause-aware hints, frozen open hints under wrong/undo moves, resolved close/evaluation, replayed contradictory-placement evaluation, seed review, settings, retry, result and packs. |
| Playwright Firefox 159 + worker-blocked probes | Passed: Classic Medium, Color 5 Hard, beta-off Classic and Play Seed; Chrome and Firefox with `Worker` forced to throw prepared Quick Play via the main-thread fallback. The final-build Firefox probe confirmed the Nonogram open hint survives wrong mark, undo, Hint press and partial application with identical text/highlights, and closing/reopening a pending hint restores `step 3 of 3` during the cooldown with no page errors. |

The final documentation draft added one changelog fragment; `npm run
changelog:check` passed with 37 fragments valid. Re-run and record the final
count after all branch changes. The test runs create and drop their own
databases. `tests/nonograms-smoke.mjs` is registered in `tests/browser-suite.mjs`
with its own isolated database; the smoke's server defaults to port 4401 and
`AVIARIUM_NONOGRAMS_TEST_DATABASE_URL`, and accepts
`AVIARIUM_CHROMIUM`; `tests/browser-suite.mjs` runs it after the Sudoku suite and
before the isolation/runtime checks. The final browser run must cover the Nonograms smoke, the
adapted smoke suite and the shared runtime/isolation checks.

Focused regression runs by the lead against the same production build (each
with its own disposable database and browser where applicable) all passed:

| Focused check | Result |
| --- | --- |
| `tests/pack-migration.mjs` | Passed: legacy pack revisions, saves and completions preserved. |
| `tests/localization-smoke.mjs` | Passed: offline language switching and localized guides. |
| `tests/challenges-smoke.mjs` (Nonogram challenge opened through the runtime frame) | Passed: challenge lifecycle, replay, review and badge. |
| `tests/sudoku-smoke.mjs` | Passed: Sudoku worker, controls, hints, seed review, settings, packs. |
| `tests/sokoban-smoke.mjs` | Passed: controls, seed replay, result and guide. |
| `tests/leaderboards-smoke.mjs` | Passed: boards, cooldown, Nonograms tier board, 2048/Zip migrations, moderation, notices and exact-board play. |
| `tests/oidc-smoke.mjs` | Passed: OIDC, local play, test-role and download/offline flows. |
| `tests/platform-fixture-smoke.mjs` | Passed: third-game platform fixture. |
| `tests/beta-test-environment-smoke.mjs` | Passed: beta defaults, opt-out and leaderboard visibility. |
| `tests/cartridge-isolation.mjs` | Passed: sandbox, CSP, storage, workers and assets. |
| `tests/cartridge-runtime-smoke.mjs` | Passed: production flow and normal runtime shell. |
| Public HTTPS preview manual probes (Chrome) | Passed: beta/conditional Quick Play (including mounted beta toggling and saved Color/15 restoration), Classic v2 and Color v1 Quick Play, Color pack and trail facts, guide demo, Share, Play Seed, and legacy `aviarium-game-nonograms` cache migration. |

Focused Nonogram smoke run on the 20:09 build (`dist/apps/server/src/app.js`
20:09:13, web bundle `index-BWS0_641.js` 20:09:06, Nonograms package generation
`bc950aac4c25c34b`):

```sh
AVIARIUM_NONOGRAMS_TEST_DATABASE_URL=postgresql://postgres:test@127.0.0.1:55432/aviarium_nonograms_focus \
  AVIARIUM_CHROMIUM=/usr/bin/google-chrome node tests/nonograms-smoke.mjs
```

Default port 4401, fresh disposable database, `TEST_ENVIRONMENT=true`,
`LOGIN_ENABLED=false`, `TZ=UTC`. Exit 0; all nine section markers ran; the run
ended with `Passed Nonograms smoke: Quick Play beta/conditional fields, guide,
packs, hints, settings, result, offline package and legacy cache migration.`; no
page errors. The temporary database was dropped and `tests/.tmp-*` removed after
the run.

The focused `tests/nonograms-smoke.mjs` run and the focused regression smokes
above are green for build7; `tests/smoke.mjs` passed standalone on the 19:33
build (fresh DB, `TEST_ENVIRONMENT=false`, `LOGIN_ENABLED=true`, port 4402; it
printed `Nonograms checks passed: shared pack and progress routes, validation,
drag, and offline Quick Play sync.`). The first full browser suite then passed
on build7. The post-preview fixes described below were built as builds 8–11,
verified by focused smoke runs on builds 9 and 11 and full browser suites on
builds 10 and 11; those results are recorded in the commands table and the
post-preview section.

## Compatibility confirmation

- **Historical Nonogram saves.** Format 1 Classic and format 2 Color saves
  without `hintState`/`hintCooldownPausedAt` still parse and prepare through the
  ordinary save path, keeping their board, marks, `hintsUsed` and historical
  cooldown behavior. `packages/nonograms/src/hint-state.test.ts` covers historical
  saves without hint state and invalid/incompatible persisted hints, which restore
  no hint. `packages/nonograms/src/runtime-helpers.test.ts` covers the
  pre-hint-state save shape and paused-cooldown helpers. The existing reset and
  Color save-validation tests remain.
- **Previously shared seed codes.** Fixed historical `AVS1.` v1 Classic, v1
  Color and v2 Classic codes parse to their original descriptors and regenerate
  the same boards and quick-play IDs (`packages/nonograms/src/runtime-helpers.test.ts`).
  `tests/nonograms-smoke.mjs` opens fixed historical codes through the Play Seed
  screen and verifies the prepared/restored board: v1 Classic seed
  `11111111-1111-4111-8111-111111111111` (ID
  `nonograms-quick-03c320aa59fc2c59ee6b2381b8e34473`, title `Random puzzle`),
  v1 Color seed `33333333-3333-4333-8333-333333333333` (ID
  `nonograms-quick-e027970cd25b23746c67ff5ac4ef9548`, title `Color`) and v2
  Classic seed `22222222-2222-4222-8222-222222222222` (ID
  `nonograms-quick-0bb95c3c6d50a6c47cdecdce6242a30f`, title `Classic`), plus
  v2 Medium (`44444444-4444-4444-8444-444444444444`) and v1 Hard
  (`77777777-7777-4777-8777-777777777777`) attempts. Sender options remain in the
  format but are not adopted by the receiver. No previously supported version
  (1 or 2) was dropped.
- **Color beta boundary and existing data.** Color seed codes remain accepted
  regardless of the **Show beta games** preference: seed parsing has no beta
  gate, and `runtime-helpers.test.ts` replays fixed v1 Color codes. Existing
  Color saves and Painted Aviary progress remain as before, and no per-board
  leaderboard filter was added. `tests/nonograms-smoke.mjs` checks beta-off/on
  Quick Play fields, Painted Aviary visibility and saved-selection resolution;
  its fixed v1 Color Play Seed replay runs in the beta-enabled sequence. The
  lead's manual preview probe with beta off prepared and played that same v1
  Color code and showed all nine Color leaderboard boards; the seed-parse path
  itself has no beta gate.
- **Titles and facts.** New v2 Classic levels use `Classic`; frozen v1 Classic
  keeps `Random puzzle`; v1 Color uses `Color`; historical stored titles remain.
  `packages/nonograms/src/game.test.ts` and `runtime-helpers.test.ts` cover the
  title and presentation-fact behavior (`gridSize` `5x5`, Color `colors`,
  locally attached facts). History/Continue show server or locally attached
  facts; legacy `5 × 5 · N colors` detail is replaced by the declared facts.
- **Final verification.** `npm test` passed 432 tests; build, cartridges check
  (generated registry current for all six games), architecture check (271 files
  and 1,244 imports) and changelog check (37 fragments) passed. The focused
  `tests/nonograms-smoke.mjs` run and the focused regression smokes passed;
  `tests/smoke.mjs` passed standalone on the 19:33 build and again in the full
  suite on the final build. The full browser suite (`npm run test:browser`)
  passed (exit 0) on builds 7, 10, 11, 12, 14 and the final build15 (generation
  `676369299f84ab9a`): pack
  migration, OIDC/download/local/test-env flows, localization, beta defaults,
  `smoke.mjs`, leaderboards, challenges, platform fixture, Sokoban, Sudoku,
  `nonograms-smoke.mjs`, isolation and runtime test/production flows all passed.
  Package and preview details are below.

## Focused evidence

### Isolated Nonograms runtime and legacy removal

- `packages/nonograms/cartridge.manifest.json` declares the runtime entry,
  `nonogram-quick-play` worker, styles, modes and package version 2.
  `packages/nonograms/runtime/` contains the entry, gameplay surface, shared
  hint usage, guide demo, runtime helper integration, worker and CSS.
- `packages/cartridge-sdk/src/architecture-config.ts` and
  `repository.test.ts` reduce Nonograms to the server adapter and
  `nonogram-boards.ts`, classify `packages/nonograms/runtime/` as game runtime
  UI, list the runtime CSS as game CSS and freeze an empty legacy browser UI
  list. The browser no longer imports the Nonograms game definition;
  `cartridge-definitions.ts` has the three remaining legacy games.
- The legacy Nonogram browser files (`Nonograms.tsx`, `nonograms-web.tsx`, guide,
  hint drawer, worker, stroke/color helpers, CSS, seed test) and the
  Nonogram platform CSS/messages are removed. `npm run architecture:check`
  passed with 271 files and 1,244 imports; `tests/cartridge-isolation.mjs` and
  `tests/cartridge-runtime-smoke.mjs` also passed.

### Worker generation, seed review, Share and Play Seed

- `packages/nonograms/src/runtime-helpers.test.ts` covers seed descriptors and
  Play Seed codes (v1 Classic, v1 Color, v2 Classic, raw Quick Play, defaults,
  unknown keys, wrong/unsupported versions), Share payloads and options,
  effective preferences, pack location/rules, new-game levels, presentation
  facts and historical saves.
- `tests/nonograms-smoke.mjs` checks Quick Play starts without a server
  `/api/games/nonograms/quick-play` request, worker generation, Color/Classic
  selection behavior, Play Seed preparation/errors/repeat input/no attempt
  before Start, receiver Game settings, Share round trip and historical code
  replay; all passed in the green focused run.

### Shared strategic hints, accounting and persistence

- `packages/nonograms/src/hint-state.test.ts` covers restore validation,
  historical saves, open/dismissed/viewed/revealed state, pending/partial/
  resolved/invalid evaluation, original-hint restore in open and dismissed
  states regardless of later board changes, structural rejection (format,
  geometry, palette, completed), Color forced marks and reset clearing hint
  state.
- `packages/nonograms/src/runtime-helpers.test.ts` and `contracts.ts` cover
  pause/resume cooldown arithmetic, `hintCooldownForStage` (8 s per stage),
  reset preserving accounting/cooldown and dropping the hint.
- `packages/nonograms/src/game.test.ts`/`puzzles.test.ts`/`colors.test.ts`
  cover hint selection/deductions (including Color), per-line recomputation and
  unchanged solver behavior.
- `tests/nonograms-smoke.mjs` exercises the shared panel through all three
  stages, per-stage eight-second cooldowns, pause freeze/resume, dismiss/reopen,
  Escape-only close, open-panel glow/no-shake/no-advance, closed cooldown fill,
  no-hint shake, revealed-stage revisit/swipe/keyboard behavior, board/control
  geometry and 200% text scrolling, unrelated-move persistence, player-applied
  deductions (no Apply/solve button), frozen open hints under partial, complete,
  wrong, unrelated and undo moves (unchanged text/highlights, no success
  feedback, unchanged cooldown), Hint-while-open glow, pending close/reopen with
  preserved progression, resolved close followed by evaluation (cooldown
  feedback then a fresh hint), reset/completion clearing, a post-reset wrong
  mark preserved while open and then evaluated after close/cooldown into the
  conflict request, ephemeral conflict/no-hint messages staying open under a
  fixing move and closing, one-per-request `hintsUsed` accounting, and full
  close/offline-reopen persistence of original open/dismissed panel,
  viewed/revealed stages, usage and cooldown. It checks that historical saves
  without hint state restore no hint, no invented cooldown or panel, and that a
  fresh request works normally. All passed in the green focused run; the
  test-only fixture packs provide the `No hint available`, conflict, `hints:
  false`, `hideClueConflicts` and `timeTrial` cases.

### Saves, Pause/Resume, Reset and result lifecycle

- `packages/nonograms/src/reset.test.ts`, `contracts.ts` and `hint-state.test.ts`
  cover reset semantics and optional save fields.
- `tests/nonograms-smoke.mjs` covers Pause/Resume (clock and cooldown stop/resume,
  input blocking, checkpoint), Reset confirmation and same-attempt preservation,
  Auto Solve test-only, result sheet, disabled/cells/controls stability, new game
  and leaderboard behavior. All passed in the green focused run, including the
  preference-sync regression (one PATCH per toggle) that previously kept the
  result leaderboard on "Posting your result…".

### Packs, beta content and conditional Quick Play

- `packages/cartridge-sdk/src/quick-play-options.test.ts`,
  `manifest.test.ts` and `repository.test.ts` cover beta choice/pack
  declarations, conditional field activation, nearest-valid-lower resolution,
  stale beta selections, hidden-field remembered state, defaults satisfiable
  with beta on and off, and beta-pack ownership. The rendered hiding, omission
  from generation input and persistence behavior is covered by the browser
  smoke.
- `tests/nonograms-smoke.mjs` covers beta off/on Quick Play and Painted Aviary
  visibility, Classic-only defaults with beta off, Grid size only under Color,
  Classic generation ignoring remembered size, Classic with Extreme or Genius
  resolving to Hard on switching to Color, saved Color → Classic fallback, and
  beta restore. All passed in the green focused run, including the assertions
  that hidden fields are absent from the generation input and that beta-off
  Classic generates a 10×10/15×15 Hard level without a remembered 5×5 size.
- `tests/sudoku-smoke.mjs` remains the regression for the earlier per-choice
  `requires` extension; it passed in the focused regression run (`tests/sudoku-smoke.mjs`
  in the table above).

### Offline package and legacy download-cache migration

- `tests/nonograms-smoke.mjs` covers cached-package offline Quick Play/Play Seed/
  save resume and the `aviarium-game-nonograms` legacy cache migration: the old
  cache is kept while offline, the packaged generation installs on the online
  check, the old cache is removed only after the package is stored, saves
  survive, and the migrated package then plays offline. The service-worker logic
  is `legacyPackagedCaches` / `migrateLegacyPackage` in `apps/web/sw.txt`; the
  remove-game path deletes any legacy cache and package expiry runs only after
  migration has removed it. The browser migration sequence passed: offline check
  kept the legacy cache, online check installed and verified the package, the old
  cache was deleted only after storage, saves survived and the migrated package
  played offline. Removal/expiry cleanup paths were reviewed in code but not
  separately browser-tested.
- The broader smoke suite covers offline package preparation and resume for the
  runtime path (including Nonogram offline Quick Play, resume and sync):
  `tests/smoke.mjs` passed with the adapted Nonogram sections; the
  Nonogram-specific seed/hint/settings/packs/cache coverage lives in
  `tests/nonograms-smoke.mjs`.

### Game settings and preference sync

- `apps/web/src/game-settings.test.ts` covers namespaced resolution, legacy flat
  fallback, captured attempt options and preserving other games/keys.
- The nonograms browser smoke toggles Hints and Show timer through the
  platform-owned Game settings screen; after each toggle it asserts exactly one
  preferences PATCH, a revision increase of one and an empty local pending map,
  then reloads to confirm persistence, checks the stored `gameSettings`
  namespace and verifies existing attempts keep their captured settings while
  new attempts capture the disabled values. Restoring both settings asserts two
  further PATCHes, and the V2_EASY completion/result leaderboard resolves without
  any IndexedDB workaround.
- **Platform bug fixed:** `apps/web/src/preference-sync.test.ts` covers value
  comparison of structured-cloned pending preferences and preservation of newer
  edits/unsent keys. Before the fix, toggling a nested `gameSettings` value left
  `pending.gameSettings` set forever, so `sendPreferences()` looped PATCHes and
  `sync()` never resolved (holding the result leaderboard on "Posting your
  result…" and blocking offline sync). `storage.ts sendPreferences()` now calls
  `clearSentPreferences()` from `preference-sync.ts`. The lead's manual preview
  probe confirmed one PATCH and cleared pending after each Hints toggle; the
  focused smoke's settings/result/leaderboard checks confirm it in the browser
  (results below).

### Shared presentation, settings, localization and other games

- `packages/cartridge-design-system/src/header.test.ts` covers the shared header,
  timer format, standard vocabulary (including `Classic` and `Color`) and hint
  panel/trigger structure. `repository.test.ts` requires runtime gameplay
  packages to render `GameplayHeader` and the page shell.
- `tests/nonograms-smoke.mjs` checks the shared page shell, the
  `GameplayHeader` hierarchy/context/timer, `.cds-button` tool controls and
  `aria-pressed` toggles, `Undo` terminology, viewport fit at 393×852,
  812×375, 375×812, 1280×900 and the short 393×600 hint viewport, and guide
  auto-size. All passed in the green focused run.
- `tests/smoke.mjs` Nonogram sections and the Nonogram Daily Challenge flow in
  `tests/challenges-smoke.mjs` were adapted to the runtime frame, shared
  header/hints, package cache and legacy-cache migration; both passed (see the
  focused table and the full-suite result above/below). `tests/nonograms-smoke.mjs`
  is the new focused suite and `tests/browser-suite.mjs` runs it after Sudoku.
  `tests/leaderboards-smoke.mjs`, `tests/oidc-smoke.mjs`,
  `tests/localization-smoke.mjs`, `tests/pack-migration.mjs` and
  `tests/cartridge-runtime-smoke.mjs` had no Nonogram UI selectors to change and
  passed unchanged.

## Package and performance

The final production build (build16, after the owner-approved frozen-open hint
interaction and guide-copy correction) emitted Nonograms package generation
`676369299f84ab9a`: main
module 412,071 B, style 30,718 B and `nonogram-quick-play` worker 128,774 B
(571,563 B total; package version 2, contract version 2, package format 1, four
modes). The same build emitted Sudoku `0e6f22b91a95d75a` (586,965 B) and left
Sokoban `eabc564759143ca3` unchanged; the guide-copy change altered the web
bundle (`index-D_fjYOID.js`) but not the cartridge package generations. The package metadata and integrity hashes
are in `dist/cartridges/cartridges.json`; `dist/cartridges` measured 2.2 MB for
Sudoku, Nonograms and Sokoban together. Earlier builds included
`d64d3ff7b862f8d9` (571,654 B), `c1fea34b892523ac` (571,150 B),
`fabd299f5233f40d` (571,666 B), `b584f03013a58d06` (571,520 B) and
`bc950aac4c25c34b` (570,418 B); the differences are the theme CSS, worker
fallback, hint boundary/action/interaction, bottom alignment and library-card
tint. Phase 5 was not separately performance-profiled; the Phase 4 measurement
method (cold/warm launch and runtime-frame heap) was not re-run for Nonograms,
and no production RSS is claimed.

## Preview

A production-build, test-mode preview of the Phase 5 branch is running from
this worktree with a disposable database (test environment, test-user
auto-sign-in, no production data). The preview address is shared in the handoff
message rather than committed here.

- **Address:** the configured public HTTPS test origin (the same relay pattern
  as Phases 2–4, reachable from the owner's devices) on the VM's loopback test
  port through the host-PC relay. The preview address is shared in the handoff
  message and is not committed here. The VM loopback and VM LAN address both
  answered `/health/ready`.
- **Why HTTPS:** cartridge packages are loaded and verified through Cache
  Storage/service-worker infrastructure, which requires a secure context; a
  plain LAN HTTP origin cannot run the installed/offline path. The configured
  public HTTPS test origin is the working test-environment preview.
- **Configuration:** database `aviarium_phase5_preview`, `TEST_ENVIRONMENT=true`,
  `TEST_ENVIRONMENT_ALLOW_LAN=true`, `LOGIN_ENABLED=false`, `TZ=UTC`; the test
  user is created on first use. No production data is used.
- **Status at handoff:** the preview was restarted from the final build16
  (`index-D_fjYOID.js`, Nonograms generation `676369299f84ab9a`, Sudoku
  `0e6f22b91a95d75a`; Sokoban unchanged).
  `/health/ready` returned `{"status":"ok"}` locally and at the public HTTPS
  URL. Manual Chrome and Firefox probes against the public URL confirmed the
  theme correction (blue-grey page, blue tint, softer border), the Nonogram
  library card's blue backdrop at 390/760/1280 px in light mode, beta/conditional
  Quick Play (including beta toggles while mounted and saved Color/15
  restoration), Classic v2 and Color v1 Quick Play, Color seed acceptance and
  all 14 leaderboard boards with beta off, pack trail facts and Painted Aviary,
  the guide demo, Share, Play Seed, Auto Solve/result/leaderboard,
  Continue/History presentation (`Classic`, difficulty and `Grid size: 10x10`),
  one preference PATCH per Game settings toggle (no loop), and the
  `aviarium-game-nonograms` legacy-cache migration. The final-build Firefox
  probe also confirmed the frozen-open/keep-open hint behavior. The focused
  smokes and full suite cover the no-Apply hint interaction, frozen open hints,
  evaluation-on-reopen and library backdrop on the final build.
  The preview stays running until the PR handoff/approval cleanup.
- The manual acceptance checklist is in the
  [Phase 5 report](cartridge-phase-5-report.md#preview-and-manual-acceptance-checklist).

## Post-preview fixes verification (2026-12-24)

The owner's first preview pass reported Quick Play failing in Firefox and the
Nonogram menu colours reading wrong/harsher than Sudoku/Sokoban. The following
was verified after the fixes; the final build is build15.

- **Firefox/worker preparation.** Playwright Firefox 159 prepared classic,
  Color 5×5 Hard, beta-off classic and Play Seed Quick Play normally against the
  public preview. In both Playwright Chrome and Firefox with `window.Worker`
  overridden to throw, Quick Play still prepared through the deterministic
  main-thread fallback. `runtime-helpers.test.ts` now covers worker error
  replies, worker crashes, missing worker source, blocked worker construction
  and the both-paths-failed error; `tests/nonograms-smoke.mjs` includes a
  worker-blocked browser context. Normal runs still use the package worker.
  Preparation failures now log their error code (`Quick Play preparation
  failed:` / `Cartridge preparation failed:`) for the next report if a failure
  persists.
- **Theme correction.** The Nonogram manifest uses the legacy blue-grey page
  (`#e5edf3` light / `#112534` dark) as `surface`, the legacy blue tint
  (`#d8e6ef` / `#2b495e`) as `tint`, and softer borders (`#aebfca` / `#4b687d`);
  game-owned `--nonogram-paper`/`--nonogram-clue` keep the cream board and blue
  clues, with matching reader/dark values. The library card image falls back to
  `tint` for `--card-art`, so restoring the blue tint gives the Nonogram card a
  visible blue backdrop at 1, 2 and 3 columns in light and dark mode (the cream
  tint previously made it match the card background). `repository.test.ts` verifies the
  manifest palette against the generated platform CSS and runtime CSS. Chrome and
  Firefox light/dark screenshots of the menu, gameplay, hint/Color board, packs,
  guide and settings were reviewed; both browsers match. Generated theme rules
  now use a forgiving `:is()` selector list so browsers without `:has()` keep
  the game-surface theme instead of dropping the whole rule. This is a palette
  and generated-CSS change; the manifest schema and presentation contract are
  unchanged.
- **Hint boundary and bottom alignment.** The Nonogram hint panel now measures
  its lower boundary from the board top rather than the desktop controls
  container top. Nonograms then adopted Sudoku's bottom-aligned board/controls
  layout instead of vertical centring, as requested by the owner and now
  documented as the default for multi-tiered/phased-hint games. Measured at
  1440×945 the panel is 204 px with the full explanation and navigation visible;
  at 1280×900 it is 138 px (one-line body with internal scroll); at 393×852 it
  is 242 px. The board/controls remain fixed when the panel opens. At very short
  desktop heights the shared panel is still limited by the header space above
  the board (pre-existing shared-panel behaviour, also in Sudoku); the bottom
  alignment gives it as much room as the layout permits without covering the
  board.
- **Firefox hint probe (final build16).** On the public preview in Playwright
  Firefox 159, a Classic Easy hint was applied to its named target and a wrong
  mark/undo and Hint-while-open press were checked: the panel, stage, text and
  highlights stayed unchanged; closing and pressing Hint reopened the pending
  stage at the previous progression during the cooldown; no page errors were
  recorded.
- **Final runs after these fixes.** On build15 (same hint packages as build16),
  the focused
  `tests/nonograms-smoke.mjs` passed standalone (exit 0, nine sections including
  the worker-blocked fallback, library-card backdrop, frozen open hints,
  evaluation-on-reopen and ephemeral keep-open behavior), and the focused
  `tests/sudoku-smoke.mjs` passed (frozen open hints, resolved evaluation and
  replayed contradictory-placement evaluation). The full `npm run test:browser`
  passed (exit 0) on build16, including the updated Sudoku and Nonogram smokes
  and cartridge isolation/runtime flows.
  One earlier build11 suite invocation aborted during `nonograms-smoke.mjs` with
  a Playwright "Target page, context or browser has been closed" error and no
  assertion failure; the standalone run and complete rerun passed. The preview
  was restarted from build16 (`index-D_fjYOID.js`, Nonograms generation
  `676369299f84ab9a`).

## Owner-directed hint policy, library backdrop and contract audit (2026-12-24)

- **Hints never apply/solve.** The owner instructed removing the Apply button and
  documenting that hints must never give the player a button to solve. Removed:
  Nonogram's `Apply deduction` action, Sudoku's elimination `Apply deduction`
  action, the shared `StrategicHintPanel` action prop/API, `.cds-hint-apply` CSS
  and the `Apply deduction` standard label/platform translation. A hint names
  and highlights the target; the player marks the square (Nonogram) or toggles
  the candidate note (Sudoku), which resolves the hint and keeps the cooldown.
  `header.test.ts` asserts no apply control on the final stage; the Nonogram
  smoke replaces Apply with a player tap on the named square and asserts no
  apply/solve button; `tests/sudoku-smoke.mjs` keeps its no-apply assertion for a
  value hint. This is a presentation-contract change explicitly instructed by
  the owner on 2026-12-24.
- **Library card backdrop.** The Library card image uses `--card-art` with
  fallback to the game `tint`; the legacy Nonogram card-art gradient was removed
  with its browser CSS, and the earlier cream `tint` made the card image match
  the card body in light mode. Restoring the legacy blue tint (`#d8e6ef` /
  `#2b495e`) gives the Nonogram card a visible blue backdrop at 1, 2 and 3
  columns in light/dark mode. The Nonogram smoke asserts the computed image
  background at 393 px and 760 px; Chrome screenshots at 390/760/1280 px light
  (and dark) confirm it, alongside menu controls using the same blue tint and
  the runtime keeping cream paper/blue clues.
- **Contract audit.** Compared with `origin/main`: the only manifest-schema
  changes are the two 2026-12-23 approved extensions (optional `beta` choices,
  `betaPacks`, field-level `requires`); runtime protocol, package format and
  executable game contract (`packages/game-sdk`, `packages/cartridge-runtime`)
  are unchanged. The two 2026-12-24 owner instructions (remove the shared hint
  action; keep hints open until explicit dismissal with game-owned validation and
  no cooldown reset on applying) are the additional presentation-contract
  changes; neither changes save schema, manifest, runtime protocol or package
  format. Additive platform/design-system work outside the manifest extensions:
  `Color` standard platform label (accepted by the owner on 2026-12-24, no
  rework), preference-sync fix, service-worker migration, `:is()`
  generated-theme compatibility, helper worker fallback, theme palette and layout
  values, and documentation. Full audit is in the Phase 5 report's contract
  review.

## Owner-approved strategic hint interaction (2026-12-24)

The final owner-approved shared requirement for Nonograms, Sudoku and future
multi-tiered hint games supersedes the earlier keep-open-on-apply interim rule:

- **Frozen while open.** While a hint is open, player moves — correct, incorrect,
  unrelated, notes or undo/redo — never close, replace or change it. The
  original deduction, stage, revealed progression, panel text and target/forced
  highlights stay as revealed. Pressing Hint while open only highlights the
  existing panel. Moves never start or reset the cooldown. Both smokes assert
  wrong moves, unrelated moves and undo with an open hint; the Sudoku smoke also
  checks that pressing Hint while open glows without shaking or changing stage.
- **Close without evaluation or feedback.** Close/Escape dismisses the panel,
  leaves the original deduction and progression stored (`open: false`) and adds
  no correctness feedback or charge. Closing never evaluates relevance. A closed
  staged hint keeps its trigger step/progression UI; there is no extra button,
  copy or success/invalid cue.
- **Evaluation on the next Hint press.** Each game evaluates the stored original
  deduction against the current board only when the player presses Hint again:
  - `pending` (including partially applied deductions; Nonogram `hintProgress`,
    Sudoku `hintStepProgress`): reopen immediately at the previous stage without
    additional charges or a cooldown reset, even during the remaining cooldown;
  - `resolved` (fully applied) or `invalid` (no longer relevant/contradictory):
    clear the old hint and request a new hint, respecting any remaining cooldown.
    If the cooldown is still running, the trigger clears the old hint and gives
    its normal cooldown feedback; the new hint is requested once the cooldown
    permits. If no cooldown remains, the new hint is generated immediately and
    charged normally. The new request is evaluated by the game's normal rules
    (conflict/no-hint messages, game solving) and is not a reopening of old
    advice.
  - The evaluation uses the current board at press time: board changes while
    closed do not mutate the stored hint, and a later board change can make the
    original deduction relevant/invalid differently.
- **Persistence.** The original hint identity, revealed/viewed stages,
  open/dismissed state, usage and remaining cooldown persist in the game-owned
  save. Restore preserves this state regardless of later board changes and
  validates structure (format/palette/geometry/indexes), not current relevance;
  relevance is evaluated at the next Hint press. A completed/failed or
  structurally incompatible state restores no hint; historical saves without
  hint state restore no invented hint. `hintState` fields are unchanged.
- **Reset and completion.** Reset and puzzle completion (including Auto Solve)
  clear the hint; completion keeps its normal result-sheet flow. Conflict,
  unsolvable and no-hint messages are not deductions: they are not persisted,
  charged or cooled down, but while open they also stay unchanged under moves
  until closed; closing discards them and the next Hint evaluates fresh.
- **No universal resolution engine.** Validity and resolution stay in each
  game's own hint-state/progress helpers and solving logic; no new save field,
  manifest field, runtime protocol or package format was added. The shared
  requirement is documented in `AGENTS.md`, `docs/cartridge-contract.md`,
  architecture/new-game/design-system/game docs and `docs/testing.md`.

Regression coverage: Nonogram unit tests for pending/partial/resolved/invalid,
original-hint restore in open/dismissed states regardless of board changes, and
structural rejection; Sudoku unit tests for placement
resolution/contradiction/pattern invalidation, partial multi-target elimination
with notes, original-hint restore regardless of board changes and structural
rejection. Nonogram browser smoke covers partial, wrong, unrelated and undo
moves leaving the open hint and cooldown unchanged; Hint-while-open glow;
pending close/reopen; resolved close followed by evaluation (cooldown feedback,
then a fresh hint); reset/completion clearing; and a post-reset wrong mark on a
fresh hint that, after close and cooldown, is replaced by the conflict request
rather than reopened. Sudoku browser smoke covers wrong move and undo while
open; resolved close followed by cooldown evaluation and a new hint; and a
replayed attempt where a contradictory placement is frozen while open, then
evaluated after close/cooldown into the conflict request. Results are recorded
in the commands table and final runs below; the unit suite is 432 tests, both
focused smokes passed on build15, and the full browser suite passed on build16.

## Known verification gaps

- Automated browser checks are desktop Chromium against the production build.
  Phase 5 awaits the product-owner manual preview and play-testing review; no
  Phase 5 Android/iOS installed-PWA pass or BOOX pass is claimed. Browser-level
  offline close/reopen is not proof of an installed PWA surviving complete app
  termination.
- The legacy Nonogram download cache migration is exercised by the service
  worker on an online check. An install upgraded while offline, or an
  interrupted migration, keeps the old cache until the next online check; the
  old legacy assets are not usable by the runtime player in the meantime.
- The legacy single JSON Quick Play selection storage is not migrated; saved
  selections start from manifest defaults. Selection persistence across beta
  toggling retains remembered hidden values only as form state and never sends
  them to generation.
- Historical generated Classic levels stored with title `Random puzzle` display
  that stored title in shared Continue/History until regenerated; historical
  leaderboard rows retain their stored titles. Historical results without
  presentation facts keep their fallback presentation.
- `gridSize` renders as `5x5`/`Grid size: 5x5` rather than legacy `5 × 5`;
  Nonograms adds no completion presentation facts and no leaderboard hint
  annotation. Nonogram leaderboard rows have no `seedCode` (asserted null in the
  smoke; pre-existing behaviour, so the generic copyable seed chip is absent).
- 1–8 colour shortcuts are browser-tested as 1, 2, 3 and an 8-no-op on a
  3-colour board; no built-in 8-colour Nonogram level exists. Guide drag is
  pointer/mouse endpoint drag plus touch taps for cells; the adapted smoke does
  not run a separate CDP touch-drag.
- Beta declarations do not hide Color leaderboard boards, saved Color attempts
  or Painted Aviary progress already held, and Color seed codes remain accepted
  with beta off. This preserves existing behavior; no per-board beta gating was
  approved. The focused smoke does not separately assert beta-off Color
  leaderboard visibility; it follows from no leaderboard beta filter being
  added. The lead's manual preview probe with **Show beta games** off showed all
  14 Nonogram boards, including the nine Color boards, and a fixed v1 Color
  Play Seed code preparing and playing while beta was off.
- History/Continue rendering of the declared `gridSize`/`colors` facts is
  covered by the unit tests for fact emission/local attachment, by the generic
  platform renderer and by the lead's manual preview probe (Continue showed
  `Classic`/`Medium`; History showed `Classic` and `Grid size: 10x10`). The
  focused Nonogram smoke does not add a rendered-History assertion.
- The Color generator was not migrated to v2; Color keeps its v1 size/difficulty
  generation. Classic→Color with Extreme/Genius resolves to Hard (legacy used
  Medium).
- With **Show beta games** off, the Painted Aviary pack is hidden from pack
  listings and does not open or play through a direct pack route. The direct
  route does not show a dedicated unavailable/not-found state; like the previous
  pack-beta hook it can remain on its loading view until navigation. No
  Nonogram-specific route or error copy was added.
- The service-worker legacy migration is platform code and is covered by the
  focused Nonograms smoke; `tests/oidc-smoke.mjs` was not changed for the
  Nonogram cache path (it passed unchanged for its existing OIDC/offline flows).
- The `No hint available` and conflict ephemeral states and the `hints: false`,
  `hideClueConflicts` and `timeTrial` pack rules are covered in the focused
  smoke through test-only fixture packs inserted directly into its disposable
  database (best-effort cleanup; not shipped content), because shipped
  built-in/generated boards are line-deduction solvable and completed boards
  hide hints. This is test-only data, not a product or contract change. The
  fixture-pack cases passed in the green focused run.
- The Nonogram Challenge is exercised by `tests/challenges-smoke.mjs` through
  the runtime frame, but that scenario uses default challenge rules; a
  Nonogram-specific challenge hints/timer rule override is not covered by the
  focused Nonogram smoke and remains a verification gap; the server/unit tests
  for challenge option groups and selection provide the contract coverage.
- Color keyboard shortcuts are exercised as 1, 2 and 3 on the three-color built-in
  board, plus 8 as a no-op; no shipped board uses all eight palette colors, so
  shortcuts 4–7 are covered by the key-handling implementation/unit-level key
  mapping rather than a browser board with eight colors. The guide's endpoint
  drag is exercised with pointer events; touch taps are exercised on game cells,
  not as a separate touch-drag gesture.
- Nonogram leaderboard rows supply no `seedCode` (pre-existing gap G9), so the
  generic leaderboard seed chip is not shown for them. Migrated package removal
  and idle expiry are covered by the shared downloads/OIDC smoke and unit/SW
  logic; a Nonogram-specific migrated-package removal/expiry browser case was
  not added.
- **Firefox Quick Play:** the owner's Firefox failure was not reproduced in
  Playwright Firefox 159 or Chrome on the preview; normal Quick Play/Play Seed
  and a forced worker-blocked environment both pass now. The branch adds the
  deterministic main-thread fallback and console preparation-error codes for
  diagnosis, but no single root cause for the owner's original Firefox failure
  is claimed. If it recurs, the logged code identifies whether preparation
  failed at package loading, the runtime handshake or generation.
- **Firefox hint coverage:** the final-build Playwright Firefox 159 probe covers
  the Nonogram frozen-open, wrong-mark, undo, Hint-while-open, partial
  application and pending close/reopen behavior. The full Nonogram and Sudoku
  hint interaction matrices are automated in Chromium; the shared panel and each
  game's validity/evaluation logic are the same in both browsers. No
  Firefox-specific hint failure was observed.
- **Short-desktop hint panel height:** the shared strategic hint panel is
  limited to the header space above the board and must not cover the board.
  Nonograms now bottom-aligns the board like Sudoku and measures from the board
  top, so at 1440×945 the full explanation fits; at 1280×900 the body is limited
  to a single internally scrolling line (Sudoku's shared panel has the same
  header-space constraint at that height). A shared design-system/layout decision
  would be needed to give the panel more space on short desktop heights without
  moving the board when it opens.
- **Theme token scope:** the approved contract defines the game page as the
  manifest `surface`, so the legacy cream-cards-on-blue-page split cannot be
  expressed as two platform surfaces without a contract change. The corrected
  Nonogram palette uses the legacy blue-grey page as `surface`, the legacy blue
  as `tint` and a softer border, while game-owned runtime variables keep the
  cream board and blue clues. The library card image's visible backdrop now
  relies on the blue `tint` fallback for `--card-art`; a future palette change
  to a tint equal to the card surface would need an explicit card-art token. The owner's "colours wrong/too harsh" feedback is addressed
  within that constraint; the exact legacy two-tone card treatment would need
  an optional page token or another approved presentation change.
- Phase 6 (2048) has not started; the 2048, Zip and Minesweeper legacy browser
  surfaces, legacy bridges and Phase 9 cleanup remain scheduled.
- `tests/nonograms-smoke.mjs` runs on default port 4401 with
  `AVIARIUM_NONOGRAMS_TEST_DATABASE_URL` (optional
  `AVIARIUM_NONOGRAMS_TEST_PORT`) and `AVIARIUM_CHROMIUM`; the final green run is
  recorded above. `tests/smoke.mjs` and the full suite provide the remaining
  browser coverage.
