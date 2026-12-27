# Verification

Run `npm run typecheck`, `npm test`, and `npm run build`. Core tests cover the solver outcomes, difficulty, generated puzzle reproducibility, move rules, leaderboard board grouping and cooldowns, and backup settings. Cartridge tests also cover runtime protocol v3 hint schemas and host/package compatibility, the platform-owned strategic hint panel and the trigger-only design system. Nonogram tests also cover Classic and Color clue derivation, touching colors and same-color gaps, format 2 save validation, Color hints, deterministic random Color generation, separate Classic/Color quick boards, verification of all six Painted Aviary boards, the runtime seed/share/pack/save helpers, saved hint state and invalidation, paused hint cooldowns, level presentation facts, the Phase 5 runtime title/level behavior, the 2048 replay, milestone, score/time and Auto Solve helpers, the Zip runtime helpers and the Minesweeper seed-code, materialization-identity, share and presentation-fact helpers. `npm test` also runs the changelog compiler and pull-request diff-rule tests in `scripts/*.test.mjs`; `npm run changelog:check` validates the actual fragments. The separate **Changelog** workflow runs on pull requests and pushes to `main` without the browser suite.

For a new game, the [new-game verification checklist](new-game-rules.md#11-verification-checklist) separates the checks required for every game from checks required only for enabled capabilities. The commands and suites below are the repository-wide minimum; run the capability-specific suites only when the game declares that capability.

## Cartridge data contracts and boundaries

Run `npm run cartridges:check` after changing a manifest or its locale
resources. It discovers the manifests, validates capabilities, versions,
options, required guide content and menu actions, optional demo references,
localization keys and referenced files, and fails when the committed
`packages/cartridge-sdk/src/generated.ts` is stale. `npm run build` runs the same
check before Vite. `npm run cartridges:generate` refreshes the generated
registration after all required files, assets and server adapter registration
exist.

`npm test` includes the cartridge contract tests in `packages/cartridge-sdk`:
manifest and registry validation, duplicate and incompatible versions, missing
localization, required guide content and menu actions, optional guide demo
references and implementations, theme token validation, presentation facts,
dependent Quick Play option validation and resolution, the approved beta
declarations and conditional Quick Play fields, build-time generation failures,
and the repository boundary check. The
boundary check follows static imports, re-exports and dynamic imports through a
TypeScript-aware graph and fails on game-to-game, game-to-platform,
shared-package-to-game and undeclared platform-to-game edges, game CSS entering
platform code, indirect routes and unresolved local imports. The explicit,
shrinking legacy adapter list lives in
`packages/cartridge-sdk/src/architecture-config.ts`. It also enforces the
platform-owned strategic hint panel boundary: runtime packages must not render
or style a panel, strategic-hint runtimes must publish protocol-v3 hint state
and handle hint actions, the design system must not export or style a panel, and
the platform player must mount the panel. See
[Platform-owned strategic hint panel](#platform-owned-strategic-hint-panel).

Run `npm run architecture:check` to print the same boundary report without the
rest of the test suite. The boundary tests build temporary repositories containing deliberate
violations and assert that each is reported; they are not only a check that the
current tree passes. A repository test also rejects new game-id branches in
generic platform modules (the three existing marketing/share/cache exceptions
are named and must be removed with their owning migration phases), compares
manifest theme tokens with the rendering CSS, compares declared guide demo
references with runtime/adapter exports only when demos are declared, and
verifies the generated registration is data-only.

How to Play validation covers mandatory localized guide content and the
`how-to-play` menu action, `guide` set to true, written-only guides with no demo
implementation or `guide-demo` mode, declared demos requiring the mode and a
game-owned implementation, and build-time rejection of missing guide content.
The written guide is rendered by the platform from manifest and locale data; it
does not start the game runtime.

For runtime game packages, `npm run cartridges:build` packages a game whose manifest runtime
entry lives under `packages/<game>/runtime/` into
`dist/cartridges/<id>/<generation>/`. It emits a self-contained main module,
declared workers, bundled styles and declared resources, with SHA-256 integrity
and byte metadata in `dist/cartridges/cartridges.json`. The Vite production
build embeds the package catalog as the shell asset `/cartridge-packages.json`
and copies the package files under `dist/web/cartridges/`; the service worker
caches versioned package generations. No game uses the legacy manifest runtime
metadata or `apps/web/game-assets.ts` offline list now. Nonograms is packaged
from Phase 5, 2048 from Phase 6, Zip from Phase 7 and Minesweeper from Phase 8.

`npm test` includes the Phase 2 protocol, package, host-fallback and
presentation-fact tests. The browser suite runs two additional scripts against
the production build and actual service worker:

- `tests/cartridge-isolation.mjs` builds a deliberately misbehaving runtime in a
  sandboxed CSP document. It asserts the sandbox attribute, opaque frame, denied
  platform document/storage/style access, denied IndexedDB/Cache Storage/service
  worker APIs, blocked same-origin and external fetches, blocked same-origin
  workers/images, working Blob worker and data images, blocked popups/top
  navigation, cross-runtime document isolation and the documented unauthenticated
  self-navigation limit. It needs Chromium, not a database.
- `tests/cartridge-runtime-smoke.mjs` starts two disposable test/production
  servers and uses persistent browser profiles. It verifies the platform top bar
  order, manifest theme colours, dark runtime page colours, the transparent
  no-border top bar, the full-size Back, compact stacked action controls, the
  equal Pause treatment, the reduced top gap, the removed stage border, pointer-
  only focus suppression, English/Dutch labels, reader mode, reduced motion,
  Pause and automatic visibility pause, reset confirmation and same-attempt
  reset, the keyboard reset shortcut, share payload, test-mode Auto Solve worker,
  result/new-game integration, cached package contents, closing and reopening
  the browser offline at `/` and `/index.html` to restore saved progress and
  shell artwork, an offline app-route fetch, the root shell alias, a missing
  active `/index.html` served from the alias, an aborted artwork response during
  shell install, queued offline sync with the test-environment identity, and
  absence of test completion in production. Run it with
  `AVIARIUM_CARTRIDGE_TEST_DATABASE_URL` and
  `AVIARIUM_CARTRIDGE_PROD_DATABASE_URL` pointing at two disposable databases;
  `npm run test:browser` creates them automatically. The default ports are 4371
  and 4372.

The existing `tests/sokoban-smoke.mjs` now runs gameplay through the runtime and
keeps its motion, gesture, seed, result and guide checks. The regular smoke suite
asserts that the Nonogram featured hero uses the classic cockatoo pack cover, not
the colour pack. The Nonograms checks run through the runtime package; see
[Nonograms](#nonograms).

These are desktop Chromium checks against the production build. They do not
replace the mandatory Android/iOS installed-PWA real-device gate (BOOX was
deferred by the owner for now). The Phase 2 gate was owner-confirmed. Phase 3
has its owner manual preview and device play-testing checklist in the
[Phase 3 report](cartridge-phase-3-report.md). Phase 4 has its owner manual
preview and play-testing record in the
[Phase 4 report](cartridge-phase-4-report.md); Phase 4 was approved and merged
through PR #108. Phase 5 (Nonograms) was approved and merged through PR #110 on
2026-12-26 and Phase 6 (2048) through PR #111 on 2026-12-27; their checklists
and verification records are in the [Phase 5 report](cartridge-phase-5-report.md),
[Phase 5 verification](cartridge-phase-5-verification.md),
[Phase 6 report](cartridge-phase-6-report.md) and
[Phase 6 verification](cartridge-phase-6-verification.md). The platform-owned
strategic hint panel change was merged into `main` through PR #113; its
verification is recorded in
[the platform-owned strategic hint panel](platform-hint-panel.md). Phase 7 (Zip)
was approved and merged into `main` through PR #115 on 2026-12-27; its report and
verification record are in
[the Phase 7 report](cartridge-phase-7-report.md) and
[Phase 7 verification](cartridge-phase-7-verification.md). Phase 8 (Minesweeper)
is implemented locally on branch `agent/cartridge-phase8`; its checklist and
verification record are in the
[Phase 8 report](cartridge-phase-8-report.md) and
[Phase 8 verification](cartridge-phase-8-verification.md). No Phase 4, Phase 5,
Phase 6, Phase 7 or Phase 8 real-device pass is claimed. Browser-level offline
close/reopen is not proof of an installed PWA surviving a complete app
termination.

The platform-owned strategic hint panel change merged through PR #113 uses the
same production build and browser suite.
Its focused browser checks are updated to look for the panel in the host
document, assert covered platform-chrome inertness and host-panel focus/Escape
behavior, and cover 200% text and short viewports; see
[Platform-owned strategic hint panel](#platform-owned-strategic-hint-panel).
The final command results and known gaps are recorded in
[the platform-owned strategic hint panel](platform-hint-panel.md).

For a local Compose smoke test, install Chromium or run `npx playwright install chromium`. Set `AVIARIUM_CHROMIUM` if using a system Chromium executable. Set `AVIARIUM_TEST_URL` to the local running app. The script defaults to `http://localhost:4183`. Point it at a disposable deployment. It creates saves and exercises packs and Quick Play when administrator and player fixtures are supplied.

The localization smoke also verifies that a hanging `/api/me` cold-start request falls back to the cached session and Library, covering the iOS offline session-check case. `npm run test:smoke` tests the signed-out gate, touch and keyboard controls, undo/redo, pause, e-reader, offline reload, and starting random or seeded Quick Play puzzles offline and syncing them on reconnect. Its Nonogram section now runs through the runtime package and shared guide frame: it checks that Color and the Painted Aviary pack stay hidden without the beta preference and become available when it is enabled, that Grid size is offered only for Color, the palette and colored fills, completed/conflict feedback, offline Quick Play/resume and phone viewport fit. The focused Nonogram checks (hints, seeds, settings, packs and legacy-cache migration) live in `tests/nonograms-smoke.mjs` and are described under [Nonograms](#nonograms). Set `AVIARIUM_TEST_PLAYER` or `AVIARIUM_TEST_ADMIN` to a raw session cookie for a test account. Supply both for server permissions and privileged-browser coverage. Set `AVIARIUM_TEST_BACKUPS=1` to also exercise Run now and rolling retention in a smoke subfolder. `AVIARIUM_SCREENSHOTS` can name an existing directory for browser screenshots.

For the result sheet, complete a run and confirm that only the primary
measurement is visible during the platform celebration, that the sheet expands
at the animation's handoff, and that X closes the dark modal layer and leaves a
compact tappable score while the finished game's Back and Share stay usable.
Reopen from the compact sheet and confirm the buttons for the context: New game
in random play, To pack on a pack level, Show Challenges in a daily challenge,
Back to menu, and Leaderboard. On a non-challenge board, confirm the pinned
best row and the current-run context (including the gap and deduplication when
the run is the best). In a daily challenge, confirm the result sheet shows the
daily board's top three, a divider, then the viewer's rank with one neighbour
on each side; when the viewer places ninth, ranks 1, 2, 3 and then 8, 9, 10
appear, with no **This run** label. Confirm the section is labelled **Daily
challenge leaderboard**, the viewer is highlighted, and rows already in the top
three are not repeated. In a folded sheet, browser or device Back goes to the
game menu.
Check the short compact hold when no celebration is played, offline and
unavailable leaderboard states, zero to four metrics, a missing title's default,
reader mode, reduced motion, 200% text, and the 2048 mid-run milestone pause.
Finished-challenge review should show the final board without opening a result
sheet. The cockatiel celebration must not allow horizontal panning. No game may
render its own result panel.

For leaderboards, use two player accounts and an admin on one instance. Complete two different Quick Play seeds of the same difficulty and a pack level, then confirm both difficulty results appear, the seed's **Play this board** action opens the exact grid, and the pack level has its own board. Replay the same exact puzzle inside 30 days and confirm the replay is saved but does not replace the visible time; start a different puzzle and confirm it posts immediately. Remove a player's best result as an admin and confirm the next active time appears, the player sees the reason once across devices, and completion history and the cooldown remain. For 2048, reach the first 2048 and confirm the **Time to 2048** board already has the result while the run is unfinished, the **Score** board waits for game over, both boards appear in the game hub, and a save that reached 2048 before migration 034 gains its time result without changing its score. Run the standalone leaderboard test with `AVIARIUM_TEST_URL`, `AVIARIUM_TEST_ADMIN`, `AVIARIUM_TEST_PLAYER`, `AVIARIUM_TEST_PLAYER2`, and `AVIARIUM_TEST_DATABASE_URL` when debugging outside the combined runner.
To fill a disposable instance through the real API, run `AVIARIUM_TEST_URL=http://... npm run seed:leaderboards` (optional `AVIARIUM_SEED_USERS`, `AVIARIUM_SEED_PER_BOARD`, `AVIARIUM_SEED_DAYS`, `AVIARIUM_SEED_RANDOM`, and `AVIARIUM_TEST_COOKIE` to seed an existing account). It signs in test users, solves real Sudoku and Nonogram levels, and posts completions with varied posting dates through the test-only `seedRecordedAt` field. The signed-in leaderboard smoke covers the player summary, the top-ten board, the tied-rank rail, quick-board seed and Play, admin filters, and the labelled removal notice.
Mobile checks cover 390×844, 360×800, 320×568 and 844×390 landscape, plus 200% text: no horizontal overflow, 44px targets, sticky hub/board navigation, the two-up player summary and Quick Play grid, the collapsed board row, the twenty-at-a-time admin table, and long removal reasons that scroll inside the dialog.
The leaderboard browser checks also cover the raw **All records** view and the pack aggregate card/detail; verify the account menu opens below the upper-right profile and the bottom navigation fits at 393px with a player account.

Check the app shell and Back behavior in a browser and on a phone. On desktop the app should have a full-height sidebar with the brand, destinations, account, and offline status, and no top header. On a phone it should have a non-sticky header with the brand and account plus the fixed bottom destination bar. Gameplay and the pack roadmap should be full-screen with neither shell. Back from a pack level opened on the roadmap should return to that roadmap; Back from a level opened through Continue, History, or a leaderboard should return to that screen. A directly opened deep link should still return through its seeded canonical parents. Back must never open or resume a level, and a level opened by mistake and left without a move should not appear in Continue or as Resume. The completion result sheet should still offer **To pack** (or **New game** for Quick Play) as an explicit progression action, with **Back to menu** and **Leaderboard** below it. Confirm that `/studio`, `/api/drafts`, `/api/jobs`, `/api/games/:game/pack-drafts` and pack export URLs return 404, and that no Studio entry appears in the library or game menus.

Before a household deployment, verify the real flow against the existing Pocket ID provider. Try sign-in and sign-out and confirm User and Admin permissions. Independently confirm that two accounts see the same built-in pack levels and grades. Install and play offline on iOS, Android, and the target BOOX device. Restore a backup into a temporary database and check the relevant published level, player save, and completion. Browser storage is device-dependent, so test download, airplane mode, and reopen on the actual devices.

Run `npm run test:oidc` with `AVIARIUM_OIDC_TEST_DATABASE_URL` pointing at a disposable PostgreSQL database. This test uses Chromium and a local HTTPS OIDC fixture to check PKCE sign-in, switching between two identities, account isolation, and sign-out.

Run `npm run test:localization` after building, with
`AVIARIUM_I18N_TEST_DATABASE_URL` pointing at a disposable PostgreSQL database.
The test starts a local app and checks localized guide content, switching the
interface language offline, resuming a saved Sudoku puzzle after that change,
and syncing the language preference. Set `AVIARIUM_CHROMIUM` to use a system Chromium.

The browser suite also starts a `TEST_ENVIRONMENT=true` app and checks that
beta games appear by default, that **Show beta games** starts on, and that an
explicit opt-out persists across reloads.

To run the browser suites together, build the app and point the runner at a disposable PostgreSQL server with a user who can create databases:

```sh
AVIARIUM_BROWSER_TEST_DATABASE_URL=postgresql://postgres:password@127.0.0.1:5432/postgres npm run test:browser
```

The runner creates and removes separate databases for the OIDC, localization, signed-in smoke, Sokoban, Sudoku, Nonograms and 2048 tests. The signed-in run also executes `tests/leaderboards-smoke.mjs` with a second player fixture and the disposable database URL; it covers Sudoku and Nonograms boards, the per-exact-puzzle cooldown, 2048 same-seed replays posting again without a seed chip or exact-board replay, the early 2048 time board and its existing-save backfill, the migration that promotes previously suppressed 2048 results, tie ranks, admin removal, the once-only notice, and playing a result's exact grid. The **Verify** workflow runs the same suite on pull requests and pushes to `main`. **Publish container** calls it again when you start a manual release.

The browser suite also upgrades a database containing legacy Sudoku publications and checks that old revisions, saves, completions and hidden packs survive while the Editor role and authoring routes are retired.

## Daily challenges

The challenge foundation has pure timezone tests in
`apps/server/src/challenges-time.test.ts`; they cover UTC, Amsterdam, New York,
Kolkata, Chatham and Lord Howe, including spring gaps, fall repeats and 23/25-hour
days.

For the API and browser flow, use a disposable instance with
`TEST_ENVIRONMENT=true`, `LOGIN_ENABLED=false`, and the daily series enabled:

1. Two accounts see the same Sudoku level for the day.
2. The first account starts once; a second tab/device resumes the same
   `sessionId`. Start after completion is rejected.
3. Input-only reset clears the board and keeps the elapsed time and the same
   attempt. It does not create a new save.
4. A completion before reset posts one `challenge:<slotId>` result. The
   after-game result sheet shows the daily board's top three, a divider, then
   the viewer with one neighbour on each side. The challenge board is closed to
   new results after `ends_at`; a late completion is saved but not posted.
5. The challenge level does not appear in the catalog, general boards or the
   normal History/Continue replay. A general progress mutation for a
   `source='Challenge'` level is rejected.
6. A past day shows its final board and **Replay**. The replay is a normal
   generated game and posts to the general board. The separate **view game**
   action on a completed slot opens the finished board read-only, including
   from a save synced from another device, and Back returns to the challenge
   day.
7. Admin settings enable/disable the feature, change the reset minute and
   enabled difficulties, and **Prepare now** for today or a past `periodKey`.
8. Check the nav badge, 360/393 px and 200% text, English/Dutch, offline and
   terminal-sync states. Complete every challenge and confirm the daily card
   leaves Continue while the day's results stay on the Challenges page and the
   all-completed banner sits above the completed cards.
9. On the Challenges cards, check the game-colored portrait artwork, inline
   top-three rows, the viewer's neighbourhood with a divider when ranks are
   skipped, avatars, the highlighted viewer row without a **You** badge, the
   **Time**/**Score** column label, and the users-icon completion count whose
   accessible label reads completed players over distinct entrants.
10. Use **Leaderboard** for a time board and a score board and confirm the
    complete standings, including more than twenty entries. From `390 × 844`
    and a desktop width, browse the month calendar across a month boundary and
    open a past date in the same layout with its closed standings and **Replay**
    actions. Confirm puzzle boards appear only on the puzzle view.

The pack-content unit test uses the definition-backed Sudoku `ServerGame`
adapter, not the deleted legacy server-game module.

The unit suite runs `apps/server/src/game-fixture.test.ts`, which sends a
package-backed third definition through the server compatibility map and the
challenge derivation, and `apps/server/src/game-source-scan.test.ts`, which fails when
a platform module branches on a `'sudoku'`/`'nonograms'` string literal outside
the explicit registration/game/legacy allowlist.

The browser suite also runs `tests/platform-fixture-smoke.mjs`, which starts
`makeApp(createGameRegistry([sudokuGame, fixtureGame]))` on a disposable
database and exercises the package-backed third game through real HTTP Quick
Play, progress, leaderboard and challenge endpoints.

The browser suite runs `tests/challenges-smoke.mjs` on a disposable database. It
starts its own `TEST_ENVIRONMENT=true` server, enables a two-game series,
claims and completes one Sudoku with a second start rejected, verifies that a
completion after a long pause keeps the client-reported active time instead of
the wall clock, starts a late attempt before reset and completes it after reset,
checks that the late result is saved but not posted, checks history and launches
the replay through the generic Quick Play endpoint, checks the standings
neighbourhood and completion/entered counts, the archive month payload, the card
artwork and action labels, then checks that a finished daily card leaves
Continue, and checks the next day and the nav badge.

`TEST_ENVIRONMENT=true` also accepts the test-only
`X-Aviarium-Test-Now: <ISO>` header on challenge and progress requests so
boundary/late scenarios do not wait for real time. Production ignores it.

## Sokoban

`packages/game-sokoban/src/game.test.ts` and
`apps/server/src/sokoban-game.test.ts` cover deterministic generation for all
five tiers, equal boxes/targets, no start-solved boards, legal forward-solution
replay, save and forged-move validation, completion consistency, result
statistics, challenge capability and beta rotation exclusion, server
generated-level resolution. The tier
rubric is computed from the starting board; a test rates the same board from
the generator proof and from an exhaustive A* solution and expects the same
tier and score.

For the browser, start from `/games/sokoban` in a test-mode preview. Check the
Library hero slide, library card and menu, all five difficulties, keyboard/WASD, the D-pad, one
swipe = one move anywhere in the play surface including over buttons and a
swipe that starts on the board and leaves it, undo/reset, a centered D-pad and
Undo/Reset row at 393 px (the Dutch **Zet terug** label fits), sliding eggs,
egg-settle and nest-settle motion, four-direction facing and the Galah walk
cycle stopping with the movement slide, the current Penpot hedge frame, blocked-push hedge-clump walls, theme-specific Galah beak/foot colors, the contact-delayed smooth egg push, the 300 ms post-animation result delay, the shared result sheet
(time only during the celebration, then Moves/Undos/actions after the
animation's handoff point with no Pushes or save line), idle breathing,
continue/resume (the saved-game card title is the game name, with the Quick Play variant and difficulty on separate lines or the pack level title in the detail), seed replay with
a changed difficulty, the result overlay and leaderboard row, and the Daily
Challenge start/completion flow in test mode. Confirm there is no visible
default or in-play feedback line. Confirm there is no extra alert or
status message anywhere in play. Confirm no board row has more than eight
playable squares. Check the light and dark meadow palettes, the card art,
the guide intro and three lesson cards, reader mode, Dutch copy, reduced
motion, 200% text for horizontal overflow, and viewport fit at 390×844,
360×800, 320×568, 844×390, 768×1024 and 1280×800.
`node --import tsx scripts/sokoban-evidence.ts` prints the difficulty
calibration and startup evidence.


## Sudoku

`packages/sudoku/src/game.test.ts`, `contracts.ts` helpers and
`runtime-helpers.test.ts` cover deterministic generation, all rulesets and
rules, existing save compatibility, level/pack presentation facts, pause-aware
hint cooldowns, seed descriptors and share codes.
`packages/sudoku/src/completion.test.ts` covers the board-radius completion wave
on both board sizes. The repository checks enforce the runtime boundary and
require Sudoku's architecture exception to stay at the server adapter only.

For the browser, start from `/games/sudoku` in a test-mode preview. Check the
shared Quick Play form (Classic and Mini Sudoku; Mini offers only its supported
difficulties, and invalid saved combinations resolve automatically), that
Quick Play prepares in the runtime worker without calling the server Quick Play
route, and that the platform top bar owns Back, Pause/Resume, Reset, Share,
Auto Solve in test mode and the result sheet. Check the number pad and tools with
keyboard, pointer, long-press held digits and touch; auto notes and note deletion;
undo/redo; Reset confirmation preserving elapsed time and hint accounting;
conflict highlighting and mistake/lives feedback; Pause hiding the board and
stopping active time; Share code generation and Play Seed replay; the platform-owned strategic hint
panel (mounted in the host document) through all three stages, including each
stage's own cooldown, pause hiding the panel and resume remounting/refocusing it
with the frozen cooldown, dismiss/reopen, Escape only dismissing the hint from
both the host panel and gameplay focus, unrelated-move persistence, frozen open
hints under correct, incorrect, unrelated moves and undo (no close,
content/progression change, success feedback or cooldown change), close without
evaluation or charges, reopen of still-relevant/partially applied deductions,
replacement by a new hint for fully applied or no-longer-relevant deductions
while respecting the cooldown, Hint-button reopen/highlight/shake feedback, the
circular cooldown ring interpolated locally without a visible countdown,
revealed-stage previous/next and swipe/keyboard navigation, hidden end arrows,
the inline bold title / ` – ` / normal-weight explanation, upper-right close,
centred dots and compact navigation, no panel lightbulb,
carousel/padlock/resistance or apply button, the panel covering the top bar and
runtime header while making the top bar inert/`aria-hidden` and hiding the
runtime header, stable navigation row and board/control positions with the
playable content still interactive, use accounting, the absence of drag/used
chrome, and hint-state persistence across full close/offline resume and language
switch; internal hint scrolling at 200% text (host and runtime roots) with close
and navigation still reachable and the board/controls clear, plus the compact
whole-panel scroll path for a short landscape slot at 200% text (close stays
upper-right, navigation remains reachable, playable content stays clear); hint readability
with automatic and manually entered notes; the two number-pad layouts and equal
six-cell secondary grid;
reduced-motion and
reader-mode non-motion feedback; guide examples for groups, first move and held
digit; a completed run's result sheet and leaderboard annotation;
and the Budgies pack trail opening, completing and unlocking the next stop.
Check Classic and Mini Sudoku, historical saves and pack levels, a historical
generated Mini level, a Diagonal pack level, reader mode, dark mode, Dutch copy,
reduced motion, 200% text and viewport fit at phone portrait and landscape,
tablet, desktop and ultrawide widths. Confirm that seed review has no visible
preview board, offline Quick Play and seed review use the cached package, and
Sokoban remains functional after the shared changes.

`tests/sudoku-smoke.mjs` automates the focused browser checks. Its test server
uses port 4400 and `AVIARIUM_SUDOKU_TEST_DATABASE_URL`. The full browser suite
runs it with its own disposable database. Since the platform hint panel merged
through PR #113 it uses host-page selectors and page-relative
geometry for the platform panel, asserts the covered top bar's inertness and
the hidden runtime header, checks host-panel focus and Escape from both
documents, pauses through the platform visibility lifecycle (because the top bar
is covered while a hint is open), scales 200% text on both the host and runtime
roots, and keeps the Sudoku accounting/cooldown/frozen-open assertions. Reader
mode and reduced-motion feedback for the host panel are covered by
`tests/smoke.mjs`.

## Nonograms

`packages/nonograms/src/game.test.ts`, `puzzles.test.ts`, `colors.test.ts` and
`reset.test.ts` cover Classic and Color clues, solvers and hints, deterministic
generation, the v1/v2 descriptor split, save formats 1 and 2, forged-save
rejection, reset semantics and the new level title/presentation-fact behavior.
`packages/nonograms/src/hint-state.test.ts` covers saved unresolved hint state,
restore validation, historical saves without hint state and invalidation on a
board change. `packages/nonograms/src/runtime-helpers.test.ts` covers seed
descriptors and Play Seed codes (including fixed historical v1 Classic, v1 Color
and v2 Classic codes), share codes, effective preferences, pack location/rules,
new-game levels, locally attached presentation facts and paused cooldown
resume. The server-side Nonogram board migration and campaign tests remain in
`apps/server/src`.

The approved Quick Play extensions are covered by
`packages/cartridge-sdk/src/quick-play-options.test.ts`,
`manifest.test.ts` and `repository.test.ts`: beta choice filtering, conditional
field activation, single-offerable-choice availability, nearest-valid-lower
resolution for stale beta and conditional selections, hidden-field remembered
state, defaults valid with beta on and off, and beta-pack ownership.
`tests/nonograms-smoke.mjs` covers the rendered behavior: hidden-field omission
from generation input and hidden-choice persistence; only Classic may be offered
without the beta preference, Color and Painted Aviary stay hidden until it is
enabled, Grid size appears only for Color, and Classic generation ignores a
remembered Grid size; switching from Classic with Extreme/Genius selected to
Color resolves to Hard; a saved Color selection resolves back to a valid
non-beta choice when beta is off.

For the browser, `tests/nonograms-smoke.mjs` runs the production build against
its own disposable database and exercises the runtime package end to end:
worker-backed Quick Play without a server Quick Play request, the shared
gameplay header/page shell and shared button controls, board/clue/palette/pointer/
keyboard behavior, the platform-owned strategic hint panel mounted in the host
document (three stages, eight-second per-stage cooldowns, pause hiding the panel
and resume remounting/refocusing it with the frozen cooldown, dismiss/reopen,
invalidation and player-applied deductions, one `hintsUsed` per requested hint,
persisted open/viewed/revealed/usage/cooldown state across close/offline resume,
and ephemeral conflict/no-hint messages), the covered top bar becoming
inert/`aria-hidden` with the runtime header hidden while the board and controls
stay stationary and interactive, focus on open/resume, Escape from the host
panel and gameplay both dismissing only the hint, and 200% text on both host and
runtime roots with close/navigation reachable; Pause/Resume and Reset
confirmation, Share and Play Seed (including historical
v1/v2 codes, error cases and receiver settings), Auto Solve/result sheet/
leaderboard, pack trail progression and Painted Aviary beta gating, Game
settings persistence and capture, guide-demo auto-size, localization/Dutch
copy and viewport fit. It also checks the cached-package offline path and the
service-worker migration of a legacy `aviarium-game-nonograms` download cache.
It also blocks `Worker` in a fresh context and confirms Quick Play still prepares
through the deterministic main-thread fallback, checks the corrected blue-grey
Nonogram palette (blue tint, cream runtime paper/clues) and asserts the Library
card image has a distinct tinted backdrop at 1–2 columns in light mode. Hints
are verified to offer no Apply/solve button: the player marks the named target
themselves. Partial, complete, wrong and unrelated moves — and undo — leave an
open hint unchanged without success feedback or a cooldown change; pressing Hint
while open only highlights it. Closing a pending hint and pressing Hint reopens
the previous stage for free; closing a resolved hint keeps it stored until the
next Hint press evaluates it and replaces it with a new hint while respecting
the cooldown. A contradictory mark on a fresh hint is preserved while open; once
closed and Hint is pressed, the old deduction is cleared and the next request
reports the resulting conflict instead of reopening stale advice. The suite is registered in `tests/browser-suite.mjs` after the Sudoku suite with
an isolated database; its own server defaults to port 4401 and uses
`AVIARIUM_NONOGRAMS_TEST_DATABASE_URL` for its database. After `npm run build`,
run it directly with
`AVIARIUM_NONOGRAMS_TEST_DATABASE_URL=postgresql://… node tests/nonograms-smoke.mjs`
(optional `AVIARIUM_NONOGRAMS_TEST_PORT` and `AVIARIUM_CHROMIUM`), or as part of
`npm run test:browser`. The regular `tests/smoke.mjs` Nonogram sections were
adapted to the runtime frame, shared header, platform-owned hint panel and
packaged-cache model rather than keeping the removed legacy selectors; the
Nonogram Daily Challenge flow in `tests/challenges-smoke.mjs` was adapted to the
runtime frame and shared header for the Phase 5 migration.
`tests/leaderboards-smoke.mjs`,
`tests/oidc-smoke.mjs`, `tests/pack-migration.mjs` and
`tests/cartridge-runtime-smoke.mjs` needed no Nonogram selector changes for the
Phase 5 migration; the merged platform hint panel updates
`tests/localization-smoke.mjs` because the panel (and its dots and close control)
now lives in the host document. The dedicated smoke is the source
of truth for exact assertions.

The focused smoke inserts three test-only built-in fixture packs into its
disposable database (best-effort cleanup; never shipped content) to reach states
that shipped Nonogram boards cannot: `No hint available` (built-in and generated
boards are line-deduction solvable, and completed boards hide hints) and the
`hints: false`, `hideClueConflicts` and `timeTrial` pack rules. Since the
platform hint panel merged through PR #113 its 200% text checks scale both host and runtime
roots at 393×852 and on a short 393×600 viewport. They assert that the panel
content remains an internal scroll container whose full copy is reachable when
it overflows, that close and navigation stay inside the viewport, that the panel
is not clipped and still clears the stationary board and controls, and that text
does not overflow horizontally. The Nonogram Challenge is
exercised by `tests/challenges-smoke.mjs` through the runtime frame; a
Nonogram-specific challenge hints/timer rule override is not covered by the
focused Nonogram smoke and remains a verification gap (see the
[Phase 5 verification record](cartridge-phase-5-verification.md)). The focused
smoke's Game settings checks also assert exactly one preferences PATCH per
toggle (two on restore, with an empty local pending map) and that the completion
leaderboard resolves; `apps/web/src/preference-sync.test.ts` unit-tests the
shared value-based pending-clearing fix this guards.

To check the Nonograms migration manually, start from `/games/nonograms` in a
test-mode preview: confirm the menu, Quick Play (Classic available with beta
off; Color/Painted Aviary after enabling **Show beta games**; Grid size only
under Color), Game settings, the shared header/controls, the platform-owned
strategic hint panel (host document, covered top bar inertness, focus/Escape/
pause, 200% text and short viewports) and its persistence, Pause/Resume, Reset,
Share/Play Seed, packs, leaderboards, History/Continue presentation facts, the
guide demo, offline package playback and the legacy cache migration. Phase 5 was
merged into `main` through PR #110 on 2026-12-26; its report and verification
remain the historical Phase 5 records. The merged platform hint panel updates
the Nonograms smoke for the host panel; final command results, package details
and known verification gaps are in
[the platform-owned strategic hint panel](platform-hint-panel.md), with the
decision record in
[the platform hint panel decision record](cartridge-contract-proposal-platform-hint-panel.md).

## 2048

`packages/game-2048/src/rules.test.ts` and `game.test.ts` cover the seeded start
board, move/spawn rules, tile/list animation parity, save replay, score and
milestone validation, game-over completion, the score and time boards and the
absence of user-facing seed codes. `packages/game-2048/src/auto-solve.test.ts`
covers the deterministic test-completion turn log, its server-verifiable
completion and refusal of an inconsistent save. `apps/server/src/game-registry.test.ts`
checks that the manifest `seedSharing: false` capability reaches the server game;
the leaderboard and challenge code paths use that capability to hide user-facing
seed codes and exact-board replay while retaining internal seed data. Challenge
level views include the stored seed and generator version so deterministic
gameplay can reproduce spawns without a user-facing seed surface.

For the browser, `tests/2048-smoke.mjs` runs the production build against its own
disposable database and exercises the runtime package end to end: the game menu
and capability-driven absence of Play Seed, Packs, History, Reset, Share, Hint and
Game settings surfaces; the shared gameplay header/page shell; phone portrait and
landscape fit; keyboard and swipe moves; pause/resume active-time behavior;
Auto Solve through the result sheet with the completed board kept in place and
inactive; New game, the removed History destination, and score/time
leaderboards with no seed chip or Play this board action; a near-goal historical
save that reaches 2048, shows the milestone celebration without opening the
result sheet, continues playing afterwards and restores without replaying the
celebration; the early Time to 2048 result and completed Score result; a generic
Daily Challenge start/completion for 2048; presentation facts; and offline
package restore. The suite is registered in `tests/browser-suite.mjs` after
Nonograms with an isolated database; its server defaults to port 4402 and uses
`AVIARIUM_2048_TEST_DATABASE_URL`. Run it directly after `npm run build` with
`AVIARIUM_2048_TEST_DATABASE_URL=postgresql://… node tests/2048-smoke.mjs`
(optional `AVIARIUM_2048_TEST_PORT` and `AVIARIUM_CHROMIUM`), or through
`npm run test:browser`. The shared `tests/smoke.mjs` Continue/sync and guide
sections were adapted to the 2048 runtime and guide frames.

The platform changes required by this migration are internal and use existing
manifest and level fields: the manifest `seedSharing` capability now gates seed
codes and exact-board replay in leaderboard responses; runtime History support
follows the manifest `history` menu action, so 2048 omits it without a contract
change; and challenge level payloads include the existing optional
seed/generator-version fields. The 2048 manifest surface carries the
current-release game-page colours. There is no manifest-schema, runtime-protocol
or executable-game-contract change.
The owner-facing checklist is in the
[Phase 6 report](cartridge-phase-6-report.md); final results and known gaps are
in the [Phase 6 verification record](cartridge-phase-6-verification.md).

## Zip

`packages/game-zip/src/runtime-helpers.test.ts` covers runtime translations and
preferences, the bundled curated tier fallback, Quick Play seed preparation,
play-seed code regeneration and measured tier, seed validation, share-code
round-trips, hint presentation facts, paused hint-cooldown restoration,
pause/resume timing, New game tier preservation and approved-level reuse. The
existing Zip rules, generation, difficulty, graph and game tests keep the
unique-solution, measured-tier, save-format, ruleset, generator and
leaderboard contracts unchanged; the save schema now accepts optional
hint-cooldown timestamps for Pause-aware timing.

For the browser, `tests/zip-smoke.mjs` runs the production build against its own
disposable database and exercises the runtime package end to end: the game menu
and Quick Play with the platform seed pool, the shared gameplay header/page
shell and platform top bar, the next-step hint and its cooldown fill, Pause
freezing and Resume continuing the hint cooldown, Pause stopping active time,
platform Reset confirmation preserving the attempt, elapsed time and hint
accounting, test-environment Auto Solve completing through the result sheet
with the completed board and controls inactive, New game at the same measured
tier, and offline package restore. The suite is registered in
`tests/browser-suite.mjs` after 2048 with an isolated database; its server
defaults to port 4403 and uses `AVIARIUM_ZIP_TEST_DATABASE_URL`. Run it directly
after `npm run build` with
`AVIARIUM_ZIP_TEST_DATABASE_URL=postgresql://… node tests/zip-smoke.mjs`
(optional `AVIARIUM_ZIP_TEST_PORT` and `AVIARIUM_CHROMIUM`), or through
`npm run test:browser`. The shared `tests/smoke.mjs` guide, Quick Play, Play
Seed, touch-drag, Reset and settings sections were adapted to the Zip runtime
and guide frames.

The platform changes required by this migration are internal and use existing
manifest, seed-pool and level fields: Quick Play for games whose manifest
metadata declares a rated seed pool now prefers a platform pool seed and passes
it through the existing runtime preparation input, with the runtime's bundled
curated tier board as the fallback; shared-seed starts report through the
existing seed-pool API; and the Zip-specific cache-floor branch is removed from
the shared seed pool. Zip's manifest surface carries its current-release game-page
colours, and the declared `hintsUsed` presentation fact drives the leaderboard
annotation. There is no manifest-schema, runtime-protocol or
executable-game-contract change. The owner-facing checklist is in the
[Phase 7 report](cartridge-phase-7-report.md); final results and known gaps are
in the [Phase 7 verification record](cartridge-phase-7-verification.md).

## Minesweeper

Minesweeper runs from `packages/game-minesweeper/runtime/` as a contract-3,
package-version-2 cartridge. The unit tests cover the unchanged seed,
first-click relocation, rating, move replay and save validation, plus the runtime
helper boundary: raw and shared seed preparation, the server materialization
identity, share-code construction, save restore, fresh new-game seeds and the
`Flags` completion fact.

The production browser smoke drives the runtime through a Quick Play board,
long-press flagging, Share code generation, Pause/Resume, the preserved
window-blur pause, absence of Reset, a mine-hit loss, the shared result sheet and
the guide example (including Flag mode and Reset example) in a guide-demo iframe.
The beta test-environment smoke opens a Play Seed code, confirms the prepared
level and difficulty, runs Auto Solve, completes a winning result and checks the
`Flags: 0` leaderboard annotation. The shared runtime smoke covers the
test/production Auto Solve distinction and cached-package offline restore for the
shared runtime mechanism.

The Phase 8 migration uses the generic runtime seed-pool selection and reporting
introduced with Phase 7. Its manifest surface token carries the legacy game-page
colours, and the declared `Flags` completion fact drives the leaderboard
annotation. There is no manifest-schema, runtime-protocol or
executable-game-contract change. The owner-facing checklist is in the
[Phase 8 report](cartridge-phase-8-report.md); final results and known gaps are
in the [Phase 8 verification record](cartridge-phase-8-verification.md).

## Shared gameplay presentation

`packages/cartridge-design-system/src/header.test.ts` covers the shared
minutes:seconds timer format, localized score formatting, the shared header
component, the standard vocabulary, the trigger-only hint module, the generic
`Hint, step {step} of {steps}` label and the retained legacy labels for cached
contract-2 packages; it no longer tests or exports a panel. The platform panel's
markup is covered by `apps/web/src/platform-hint.test.ts`: inline bold title,
` – ` and normal-weight explanation, upper-right close, revealed-stage
navigation, hidden end arrows, stage dots, cooldown ring and the absence of
lightbulb/apply/carousel chrome. The header test also checks the platform
vocabulary includes `Classic` and `Color`.
`packages/sudoku/src/hint-state.test.ts` and
`packages/nonograms/src/hint-state.test.ts` cover game-owned hint restoration,
historical saves without hint state and invalid identities.
`packages/sudoku/src/grid-hint.test.ts` checks candidate emphasis with pencil
marks. `packages/cartridge-sdk/src/repository.test.ts` requires every
runtime-migrated gameplay package to render `GameplayHeader` and use the
`cds-gameplay-page` shell, checks that the shared CSS defines both, and enforces
the platform hint panel boundary: runtimes cannot render or style a panel and
must publish protocol-v3 hint state and handle hint actions, the design system
must not export or style a panel, and the platform player must mount the panel.

The Sudoku and Sokoban browser tests check the rendered game-name heading,
context subtitle, compact timer, shared primary/secondary/toggle classes,
`aria-pressed` active state, Undo terminology, shared corner radius and
44 px minimum control height. They also check at 393×852 that the header title
and bottom controls stay inside the cartridge viewport, covering the Sudoku
title/Hint clipping regression. Sudoku additionally checks the platform hint
panel's overlay geometry over the top bar and runtime header, covered-chrome
inertness and hidden runtime header, stable board/control geometry, non-overlap,
focus/Escape, pause/resume and 200% text, stage/cooldown feedback, accounting,
both number-pad arrangements and the equal six-cell secondary grid. The shared
smoke suite also verifies that at 1440×945 and 3840×1600 the board and controls
float vertically centred and a desktop hint still clears them and covers the
header, while phone portrait and short phone landscape layouts remain
bottom-aligned. Its hint flow
checks that wrong moves and undo leave an open
hint unchanged without success feedback or a cooldown change; that applying the
placement keeps the resolved hint open until the player closes it; that pressing
Hint while cooling evaluates the stored deduction and clears it without
reopening or charging; and that a later press requests a new hint. A replay
check confirms a wrong placement is preserved while open and, after closing and
the cooldown, evaluates as no longer relevant and produces the conflict request.
Unit tests cover partial multi-target elimination with notes, original-hint
restore regardless of board changes, and pending/resolved/invalid evaluation. The Nonograms smoke checks the shared page shell and
`GameplayHeader` hierarchy/context/timer, `.cds-button` tool controls,
`aria-pressed` toggles, `Undo` terminology, viewport fit at phone portrait,
phone landscape and desktop, and the platform hint panel in the host document
with Nonogram content, covered top-bar inertness, one-per-request accounting,
eight-second per-stage cooldown, pause-aware time, invalidation, persistence and
200% text behavior. `tests/smoke.mjs` covers the host panel's
reduced-motion/reader non-motion feedback, top-bar inertness and fit at phone
landscape width; the Sudoku smoke covers the 393×852 phone portrait layout.


## Platform-owned strategic hint panel

The 2026-12-26 platform-owned strategic hint panel change
([decision record](cartridge-contract-proposal-platform-hint-panel.md);
implementation notes in
[the platform-owned strategic hint panel](platform-hint-panel.md)) moves the
panel out of the isolated runtime. Aviarium mounts
`apps/web/src/PlatformHintPanel.tsx` with `platform-hint.css` from
`CartridgePlayer`; games keep `StrategicHintTrigger`, hint content and policy,
and their attempt-save persistence, publish a protocol-v3 `hint` snapshot
(including `playAreaTop`) and handle `hintAction` intents.

Unit and repository checks:

- `packages/cartridge-runtime/src/protocol.test.ts` covers strict `hint` and
  `hintAction` schemas, bounded text/geometry/step/cooldown fields,
  staged/cooldown invariants, protocol-3 and gameplay/review restrictions,
  contract↔protocol mapping (2→2, 3→3), cached contract-2 compatibility and
  rejection of contract-3 packages by a contract-2-only host.
- `apps/web/src/cartridge-host.test.ts` covers cached contract-2 packages
  staying playable while a contract-3 package is preferred, and fallback to the
  older compatible package when the current generation is corrupt.
- `packages/cartridge-sdk/src/manifest.test.ts` covers shipped manifest schema
  2, contract 3, supported [3], package format 1 and package versions; the
  registry validator rejects hosts limited to contract 2 or 1.
- `apps/web/src/platform-hint.test.ts` covers the panel markup and
  presentation: inline bold title / ` – ` / normal-weight body, upper-right
  close, no lightbulb, revealed-stage navigation, hidden end arrows, stage dots,
  cooldown ring, ephemeral messages without navigation and no apply/carousel
  chrome.
- `packages/cartridge-design-system/src/header.test.ts` covers the trigger-only
  design system, the generic `'Hint, step {step} of {steps}'` label, retained
  legacy labels for cached packages and the absence of a panel export/CSS.
- `packages/cartridge-sdk/src/repository.test.ts` enforces the platform hint
  panel boundary described under
  [Cartridge data contracts and boundaries](#cartridge-data-contracts-and-boundaries).

Browser coverage:

- `tests/sudoku-smoke.mjs` (host-page panel selectors and page-relative
  geometry) covers the panel over the top bar and runtime header, top-bar
  `inert`/`aria-hidden`, hidden runtime header, upper-right close, inline title
  styling, focus on open and resume, Escape from both the host panel and
  gameplay, pause through the visibility lifecycle (the top bar is covered while
  a hint is open) hiding the panel and freezing the cooldown, 200% text on host
  and runtime roots, navigation/swipe/keyboard, accounting,
  frozen-open/evaluation behavior and board/control stability.
- `tests/smoke.mjs` covers the host panel's reader/reduced-motion feedback,
  top-bar inertness and phone-landscape fit.
- `tests/localization-smoke.mjs` locates the panel, its dots and its close in
  the host document and keeps the localized trigger stage-label check.
- `tests/nonograms-smoke.mjs` is updated for Nonogram
  content and policy in the host panel. It keeps the eight-second per-stage
  cooldown, one-per-request accounting, pause-aware cooldown,
  frozen-open/evaluation, persistence and ephemeral messages, and updates the
  200% text and short-viewport checks for the platform panel.

Cached contract-2 packages keep their embedded panel during mixed-cache
operation; `cartridge-host.test.ts` covers package preference/fallback and the
unit tests cover protocol/contract rejection. Manual preview should confirm a
cached contract-2 package still renders its embedded panel while a contract-3
package uses the platform panel.

Expected checks for this change: `npm run typecheck`, `npm test`,
`npm run build`, `npm run cartridges:check`, `npm run architecture:check`,
`npm run changelog:check` (the lead owns the changelog fragment), focused smokes
(`AVIARIUM_SUDOKU_TEST_DATABASE_URL=... node tests/sudoku-smoke.mjs`, the
Nonograms equivalent with `AVIARIUM_NONOGRAMS_TEST_DATABASE_URL`, and the
combined smoke/localization runs), and the full browser suite via
`AVIARIUM_BROWSER_TEST_DATABASE_URL=... npm run test:browser`. No pass counts or
results are claimed here; final command results are recorded in
[the platform-owned strategic hint panel](platform-hint-panel.md).

## Phase 4 refinement verification

This section records the 2026-12-22 round as verified at the time. The
in-runtime shared panel it describes was superseded for Sudoku and Nonograms by
the 2026-12-26 platform-owned panel
([Platform-owned strategic hint panel](#platform-owned-strategic-hint-panel));
the hint game-policy, trigger and persistence checks remain relevant.

The 2026-12-22 Sudoku migration refinement round adds these focused checks:

- **Hint panel and trigger behavior.** `tests/sudoku-smoke.mjs` drives the
  shared panel through title/close placement, explanation, compact revealed-stage
  navigation, previous/forward and horizontal pointer swipes, keyboard
  left/right navigation, hidden end-stage arrows, subtle stage motion,
  cooldown ring, pause-aware cooldown, accounting and layout stability. It checks
  the panel-open Hint button always glows without shaking or advancing, the
  closed trigger shows a non-numeric fill with unchanged dimensions after
  dismissal, final-stage closure and resolution, unresolved hints reopen during
  cooldown, and cleanup before a fresh hint. 200% text scrolls inside the panel
  while board and controls remain fixed. `tests/smoke.mjs` repeats target
  readability with notes in dark reader mode and checks reduced-motion/reader
  stage and feedback behavior. `packages/sudoku/src/grid-hint.test.ts` covers
  candidate emphasis directly.
- **Play Seed intake and preparation.** The Sudoku smoke checks automatic
  preparation, no Load seed/board/option/preference editor, preparation and
  retry states, fresh preparation after re-entering the same normalized code,
  no sender-option adoption, clear invalid/wrong-game/unsupported/unsupported
  board-setting messages, puzzle information, receiver settings and no attempt
  before Start. The failure/retry check removes the cached game package, goes
  offline, waits for the bounded failure, reconnects, retries and starts. The
  broader smoke suite still covers offline seed preparation from the cached
  package. `tests/sokoban-smoke.mjs` and
  `tests/cartridge-runtime-smoke.mjs` cover the same intake on Sokoban.
- **Per-game settings.** `apps/web/src/game-settings.test.ts` covers namespace
  precedence, legacy flat fallback and preservation of other games. The Sudoku
  smoke checks the Game settings surface, persistence, removed Quick Play
  switches, resume of an earlier attempt with its captured settings, a new
  attempt with the current settings, and Play Seed receiver settings. The
  challenge smoke gives the Sudoku challenge a mandatory `autoNotes: off`
  restriction and verifies that it overrides the player setting. A Sudoku pack
  unit test checks a pack puzzle's `hints: false` rule overrides captured
  preferences. Sokoban's smoke verifies that no Game settings destination is
  invented. `tests/smoke.mjs` checks the shared menu icon mapping and the
  platform Game settings destination.
- **Play Seed identity and options.** The existing Play Seed tests preserve
  sender options in the AVS1 code, while the receiver's runtime ignores those
  options for a new attempt and uses receiver preferences. The platform does
  not rewrite the seed format. The runtime rejects unknown board keys.
- **Interactive guides.** The Dutch Sudoku guide smoke checks the held-number
  example and the main guide page for natural height and no nested scroll. The
  Sokoban smoke checks its own guide frame. The platform-host sizing mechanism is
  internal, not a protocol message.
- **Challenge Back behavior.** Runtime challenge review/replay buttons now read
  Back and use the normal leave/browser-back behavior; the challenge smoke
  verifies the return path.
- **Dependent Quick Play options.** The product owner approved the optional
  per-choice `requires` manifest extension; it is implemented for Sudoku.
  `packages/cartridge-sdk/src/quick-play-options.test.ts` covers filtering,
  closest-valid-lower resolution, stale selection handling, self/unknown/invalid
  references, field cycles, unsatisfiable choices and inconsistent defaults.
  `packages/cartridge-sdk/src/manifest.test.ts` enforces the same checks through
  `validateCartridgeManifest`. `tests/sudoku-smoke.mjs` checks that Mini offers
  only Easy/Medium, Classic/Hard followed by Mini resolves to Medium, a saved
  Mini/Hard combination resolves on reload and persists, and a Mini/Hard Play
  Seed code is rejected. Runtime and server validation remain authoritative and
  are covered by the existing runtime-helper and challenge-option tests.
- **Beta declarations and conditional Quick Play fields (2026-12-23).** The
  product owner approved these two optional manifest extensions for Phase 5,
  limited exclusively to those extensions. `manifest.test.ts`,
  `quick-play-options.test.ts` and `repository.test.ts` cover beta choices and
  `betaPacks`, field-level `requires`, hidden-field omission, one-offerable-
  choice hiding, resolution with beta on/off, invalid/cyclic references and
  defaults. `tests/nonograms-smoke.mjs` covers the rendered beta and Grid size
  behavior, and the Sudoku smoke remains the regression for the earlier
  per-choice `requires` extension.

### 2026-12-23 hint interaction, modal and completion round

This section records the 2026-12-23 round. Its hint-presentation ownership (an
in-runtime design-system panel, with no platform-to-cartridge hint message) was
superseded on 2026-12-26 by the platform-owned panel and runtime protocol v3
([Platform-owned strategic hint panel](#platform-owned-strategic-hint-panel));
the hint game-policy, trigger and persistence rules remain current.

- **Game menu Back priority.** Both `tests/sudoku-smoke.mjs` and
  `tests/sokoban-smoke.mjs` sample the complete Back hit area at mobile width,
  confirm decorative/title layers never win hit testing, and check keyboard
  focus. The shared menu layout owns the fix.
- **Share modal backdrop and focus.** `tests/sudoku-smoke.mjs` checks the native
  platform dialog covers the viewport, has a visible backdrop, covers/inertizes
  the gameplay top bar, keeps focus inside, traps Tab, closes with Escape,
  releases the top bar and returns focus to the gameplay frame. Reset uses the
  same platform modal in the Sudoku, Sokoban and cartridge-runtime smokes.
- **Completed-game layout and inactive controls.** `tests/sudoku-smoke.mjs` and
  `tests/sokoban-smoke.mjs` measure the board and gameplay controls before and
  after completion, then assert every gameplay control is disabled and the
  board is non-actionable while the result sheet is open. The controls remain
  rendered; the cartridge does not remove them or switch layout.
- **Hints, trigger and persistence.** The Sudoku smoke verified the then
  in-runtime simplified panel: one container, dedicated title-row close, explanation priority,
  centred compact dots, hidden arrows at the ends without layout shift, no
  carousel/padlock/resistance, subtle stage transitions, keyboard/swipe
  reveal-only navigation and stable board/control geometry. It verifies the
  Hint button's panel-open glow/no-shake/no-progress behavior, closed-trigger
  fill after stage 1, final stage and resolution, immediate reopening of an
  unresolved hint, no-hint cooldown shake and stable dimensions. A full app
  close/reopen while offline checks the open panel, viewed stage, unlocked
  stages, highlighting, usage and cooldown; a second close checks a dismissed
  panel, reopening at the viewed stage and immediate reuse of the revealed
  location without duplicate charges or a cooldown reset. Historical saves
  without hint state and invalid identities are covered by the hint-state and
  save-schema unit tests; they restore no hint. Reader/reduced-motion stage and
  feedback behavior is checked in `tests/smoke.mjs`.
- **Ownership (at the time of this round).** At the time of this round, the
  shared hint panel/navigation/stage-motion/trigger and inactive-control
  presentation lived in the design system, and no platform-to-cartridge hint
  message existed. Hint content, identity, validity, highlighting, cooldown
  policy, accounting and persistence stay game-owned. Game-menu Back priority,
  the Share modal and completed-game lifecycle stay platform-owned. On
  2026-12-26 the platform-owned panel superseded the in-runtime panel: panel,
  navigation and stage-motion presentation moved to the platform, the
  protocol-v3 `hint`/`hintAction` transfer was added, and no cartridge DOM
  inspection was added. The hint state still uses the game-owned attempt save,
  not a separate hint store.

The final refinement verification run must include `npm run typecheck`,
`npm test`, `npm run build`, `npm run cartridges:check`,
`npm run architecture:check`, and the full browser suite
(`AVIARIUM_BROWSER_TEST_DATABASE_URL=... npm run test:browser`). Focused
commands used while iterating were `AVIARIUM_SUDOKU_TEST_DATABASE_URL=...
node tests/sudoku-smoke.mjs`, the analogous Sokoban, localization and challenge
commands, and `tests/smoke.mjs` through the combined runner.
