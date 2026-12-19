# Verification

Run `npm run typecheck`, `npm test`, and `npm run build`. Core tests cover the solver outcomes, difficulty, generated puzzle reproducibility, move rules, leaderboard board grouping and cooldowns, and backup settings. Nonogram tests also cover Classic and Color clue derivation, touching colors and same-color gaps, format 2 save validation, Color hints, deterministic random Color generation, separate Classic/Color quick boards, and verification of all six Painted Aviary boards. `npm test` also runs the changelog compiler and pull-request diff-rule tests in `scripts/*.test.mjs`; `npm run changelog:check` validates the actual fragments. The separate **Changelog** workflow runs on pull requests and pushes to `main` without the browser suite.

## Cartridge data contracts and boundaries

Run `npm run cartridges:check` after changing a manifest or its locale
resources. It discovers the manifests, validates capabilities, versions,
options, guides, localization keys and referenced files, and fails when the
committed `packages/cartridge-sdk/src/generated.ts` is stale. `npm run build`
runs the same check before Vite. `npm run cartridges:generate` refreshes the
generated registration.

`npm test` includes the cartridge contract tests in `packages/cartridge-sdk`:
manifest and registry validation, duplicate and incompatible versions, missing
localization, guide demo references, theme token validation, presentation
facts, build-time generation failures, and the repository boundary check. The
boundary check follows static imports, re-exports and dynamic imports through a
TypeScript-aware graph and fails on game-to-game, game-to-platform,
shared-package-to-game and undeclared platform-to-game edges, game CSS entering
platform code, indirect routes and unresolved local imports. The explicit,
shrinking legacy adapter list lives in
`packages/cartridge-sdk/src/architecture-config.ts`.

Run `npm run architecture:check` to print the same boundary report without the
rest of the test suite. The boundary tests build temporary repositories containing deliberate
violations and assert that each is reported; they are not only a check that the
current tree passes. A repository test also rejects new game-id branches in
generic platform modules (the three existing marketing/share/cache exceptions
are named and must be removed with their owning migration phases), compares
manifest theme tokens with the rendering CSS, compares manifest demo references
with adapter exports, and verifies the generated registration is data-only.

For Phase 2, `npm run cartridges:build` packages a game whose manifest runtime
entry lives under `packages/<game>/runtime/` into
`dist/cartridges/<id>/<generation>/`. It emits a self-contained main module,
declared workers, bundled styles and declared resources, with SHA-256 integrity
and byte metadata in `dist/cartridges/cartridges.json`. The Vite production
build embeds the package catalog as the shell asset `/cartridge-packages.json`
and copies the package files under `dist/web/cartridges/`; the service worker
caches versioned package generations. Legacy games still use the manifest
runtime metadata and `apps/web/game-assets.ts` offline list until their phases.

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
the colour pack.

These are desktop Chromium checks against the production build. They do not
replace the mandatory Android/iOS installed-PWA real-device gate (BOOX was
deferred by the owner for now). The Phase 2 gate was owner-confirmed; Phase 3
has its owner manual preview and device play-testing checklist in the
[Phase 3 report](cartridge-phase-3-report.md). Browser-level offline close/reopen
is not proof of an installed PWA surviving a complete app termination.

For a local Compose smoke test, install Chromium or run `npx playwright install chromium`. Set `AVIARIUM_CHROMIUM` if using a system Chromium executable. Set `AVIARIUM_TEST_URL` to the local running app. The script defaults to `http://localhost:4183`. Point it at a disposable deployment. It creates saves and exercises packs and Quick Play when administrator and player fixtures are supplied.

The localization smoke also verifies that a hanging `/api/me` cold-start request falls back to the cached session and Library, covering the iOS offline session-check case. `npm run test:smoke` tests the signed-out gate, touch and keyboard controls, undo/redo, pause, e-reader, offline reload, and starting random or seeded Quick Play puzzles offline and syncing them on reconnect. Its Nonogram section checks that Color and the Painted Aviary pack stay hidden without the beta preference, enables beta games, then opens the pack, checks the palette and a colored fill, verifies the darkened completed clues and the conflict shake, starts a random Color Quick Play, and verifies that the color play surface fits a phone viewport. Set `AVIARIUM_TEST_PLAYER` or `AVIARIUM_TEST_ADMIN` to a raw session cookie for a test account. Supply both for server permissions and privileged-browser coverage. Set `AVIARIUM_TEST_BACKUPS=1` to also exercise Run now and rolling retention in a smoke subfolder. `AVIARIUM_SCREENSHOTS` can name an existing directory for browser screenshots.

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

The runner creates and removes separate databases for the OIDC, localization, and signed-in smoke tests. The signed-in run also executes `tests/leaderboards-smoke.mjs` with a second player fixture and the disposable database URL; it covers Sudoku and Nonograms boards, the per-exact-puzzle cooldown, 2048 same-seed replays posting again, the early 2048 time board and its existing-save backfill, the migration that promotes previously suppressed 2048 results, tie ranks, admin removal, the once-only notice, and playing a result's exact grid. The **Verify** workflow runs the same suite on pull requests and pushes to `main`. **Publish container** calls it again when you start a manual release.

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
