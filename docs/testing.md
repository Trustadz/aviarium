# Verification

Run `npm run typecheck`, `npm test`, and `npm run build` for every code change.
For manifest, runtime or registration changes also run `npm run cartridges:check`
and `npm run architecture:check`. For application, migration or release-workflow
changes run `npm run test:browser` against disposable PostgreSQL.

`npm test` covers:

- the shared game contract (`packages/game-sdk`), cartridge manifest schema and
  validation, generated registration, presentation-fact schema, Quick Play
  option dependencies and beta declarations, runtime protocol v3, package
  compatibility, host/package fallbacks and the platform-owned hint panel;
- content ownership: game labels and error codes resolve through the game
  dictionary, platform component text stays platform-owned, game-owned manifest
  strings are absent from the platform dictionary, artwork/resources/pack
  covers stay inside the game package, game-specific dependencies are not
  declared by the platform root, and the Dockerfile copies every workspace
  manifest without naming a game. Built-in level ids are checked for global
  uniqueness across games;
- each game's rules, generators, save codecs, pack verification, seed and share
  helpers, runtime helpers, hint state/cooldowns and presentation facts;
- server registries, saved-attempt handling, leaderboards, daily challenges,
  pack content, backups and the beta-graduation release guard;
- the changelog compiler and pull-request fragment rules in `scripts/*.test.mjs`.

`npm run changelog:check` validates the actual fragments. The separate
**Changelog** workflow runs on pull requests and pushes to `main` without the
browser suite.

## Cartridge contracts and boundaries

Run `npm run cartridges:check` after changing a manifest, its locale resources,
or the generated registration. It discovers the manifests, validates
capabilities, versions, options, required guide content and menu actions,
optional demo references, localization keys and referenced files, and fails
when `packages/cartridge-sdk/src/generated.ts` is stale. `npm run build` runs it
before Vite. `npm run cartridges:generate` refreshes the generated registration
after all required files, assets and server adapter registration exist.

The cartridge contract tests cover manifest and registry validation, duplicate
ids/orders, incompatible versions, missing localization, required guide content
and menu actions, optional guide demo references and implementations, theme
token validation, presentation facts, dependent Quick Play options, beta
declarations, conditional field visibility, build-time generation failures and
the boundary check. `npm run architecture:check` prints the same boundary report
without the rest of the suite. The boundary tests construct temporary
repositories with deliberate violations and assert each is reported. A
repository test rejects game-id branches in generic platform modules, compares
manifest theme tokens with the rendering CSS, compares declared guide demos with
runtime demo maps only when demos are declared, and verifies the generated
registration is data-only. There are no legacy browser adapter exception lists:
the allowed server adapter files and runtime directories are explicit in
`packages/cartridge-sdk/src/architecture-config.ts`.

For runtime game packages, `npm run cartridges:build` packages the game into
`dist/cartridges/<id>/<generation>/`. It emits a self-contained main module,
declared workers, bundled styles and declared resources with SHA-256 integrity
and byte metadata in `dist/cartridges/cartridges.json`. The Vite production
build embeds the package catalog and copies the package files under
`dist/web/cartridges/`; the service worker caches versioned package
generations. Runtime packages do not embed the manifest, so earlier manifest
schema changes do not invalidate cached packages. A package that is
incompatible with the host contract is never activated. Contract-2 packages
remain playable with their embedded hint panel; contract-3 packages use the
platform panel.

The repository test enforces that runtime packages cannot render or style a
strategic hint panel, that strategic-hint runtimes publish protocol-v3 hint
state with `playAreaTop` and handle `hintAction`, that the design system exports
only the game-placed trigger, and that the platform player mounts
`PlatformHintPanel`. Runtime gameplay must use `GameplayHeader` and
`cds-gameplay-page`, and the shared design system must retain those classes.

## Browser suite

For a local browser smoke, install Chromium or run
`npx playwright install chromium`. Set `AVIARIUM_CHROMIUM` to use a system
Chromium executable and `AVIARIUM_TEST_URL` to point at a running disposable
app. The standalone scripts default to `http://localhost:4183` where applicable.
Set `AVIARIUM_TEST_PLAYER` or `AVIARIUM_TEST_ADMIN` to a raw session cookie for
a test account. Supply both for server permissions and privileged-browser
coverage. Set `AVIARIUM_TEST_BACKUPS=1` to exercise Run now and rolling
retention. `AVIARIUM_SCREENSHOTS` can name an existing directory for screenshots.

To run the whole suite, build the app and point the runner at a disposable
PostgreSQL server whose user can create databases:

```sh
AVIARIUM_BROWSER_TEST_DATABASE_URL=postgresql://postgres:password@127.0.0.1:5432/postgres npm run test:browser
```

The runner creates and removes its own databases. It runs:

- `tests/pack-migration.mjs` — legacy publication preservation and retired
  authoring routes.
- `tests/oidc-smoke.mjs` — PKCE sign-in, identity switching, isolation and
  sign-out.
- `tests/localization-smoke.mjs` — localized guide content, offline language
  switching and the hanging-session fallback.
- `tests/beta-test-environment-smoke.mjs` — test-environment defaults and
  opt-out, beta leaderboard visibility, Play Seed, test completion, Tap Three
  (the test-only reference game), the `Flags` fact and delayed local persistence
  before Back navigation.
- `tests/smoke.mjs` — signed-in library, navigation, shared controls, result
  sheet, Quick Play, guide content, offline reload and sync across games.
- `tests/leaderboards-smoke.mjs` — boards, cooldown, score/time boards without
  seed replay for 2048, moderation, notices, exact-puzzle play, the Zip
  graduation wipe, the beta-graduation release guard and the attempt/favourite
  data migrations.
- `tests/2048-smoke.mjs` — the packaged runtime plus the visible Best score and
  online/offline previous-personal-best behavior, including a first-run
  celebration and a forced server best preventing celebration on the next run
  and after offline resume.
- `tests/challenges-smoke.mjs` — daily scheduling, claims, late results,
  standings, replay and archive behavior.
- `tests/platform-fixture-smoke.mjs` — a package-backed third definition through
  real HTTP Quick Play, progress, leaderboard and challenge endpoints.
- `tests/game-lifecycle-smoke.mjs` — an empty game registry, adding and removing
  a game, retained data after removal, another game still working, data
  returning after re-registration, and the database rejecting a second game's
  claim to a level id at another revision.
- `tests/zero-game-smoke.mjs` — a real source tree with every game package
  removed: regeneration, architecture check and production build, then a
  browser check of the empty Library and game-free About page.
- `tests/sokoban-smoke.mjs`, `tests/sudoku-smoke.mjs`,
  `tests/nonograms-smoke.mjs`, `tests/2048-smoke.mjs` and `tests/zip-smoke.mjs`
  — focused game flows through the packaged runtime.
- `tests/cartridge-isolation.mjs` — a deliberately misbehaving runtime in a
  sandboxed CSP document: sandbox/CSP, platform document/storage access, network,
  workers, assets, popups, navigation, cross-runtime isolation and the documented
  unauthenticated self-navigation limit. It needs Chromium, not a database.
- `tests/cartridge-runtime-smoke.mjs` — two disposable test/production servers
  with persistent profiles: top bar and controls, theme/localization, reader and
  reduced motion, Pause/automatic pause, Reset and Share, test-mode Auto Solve,
  result/new-game integration, cached package contents, offline reopen at `/` and
  `/index.html`, root shell alias, artwork repair, queued offline sync with the
  test-environment identity, and production non-exposure of test completion. Use
  `AVIARIUM_CARTRIDGE_TEST_DATABASE_URL` and
  `AVIARIUM_CARTRIDGE_PROD_DATABASE_URL` for the two databases; the runner
  creates them and uses ports 4371 and 4372.

These are desktop Chromium checks against the production build. They do not
replace the installed-PWA real-device gate. Real-device verification covers
Android and iOS installed PWAs with the production build and service worker:
install, launch, download a cartridge, save progress, fully close, disable the
network, reopen, launch offline, execute worker-backed functionality, restore,
leave and reopen, reconnect and synchronize. BOOX expectations remain documented
but its installed-PWA gate is deferred. Browser-level offline close/reopen is not
proof of an installed PWA surviving a complete app termination.

### Test environments

Test and production are separately configured deployments with separate public
origins and databases. `TEST_ENVIRONMENT=true` is the single environment
authority. It supplies the test icon and manifest, defaults **Show beta games**
on, exposes test-only roles and test-only request headers, permits test-only
challenge operations, and enables Auto Solve in the platform top bar. Production
does not expose or dispatch test completion. A test PWA retains its
server-confirmed environment identity for offline operation and only syncs that
data to its originating environment.

A manifest with `testOnly: true` is listed and registered only on deployments
running `TEST_ENVIRONMENT=true`. Production catalogs and routes hide it. Tap
Three is this reference game: it verifies mandatory Pause/Resume, test
completion, save/restore, completion reporting, active time, shared controls,
theme tokens and How to Play with no optional features and no game-id branch.

`TEST_ENVIRONMENT=true` also accepts the test-only `X-Aviarium-Test-Now: <ISO>`
header on challenge and progress requests so boundary and late scenarios do not
wait for real time. Production ignores it.

### Daily challenges

The pure timezone tests in `apps/server/src/challenges-time.test.ts` cover
UTC, Amsterdam, New York, Kolkata, Chatham and Lord Howe, including spring gaps,
fall repeats and 23/25-hour days. The browser challenge suite covers the
claim/resume flow, closed boards, late completions, standings windows,
completion counts, replay, archive months, card artwork, action labels, the nav
badge and the test-only clock header.

### Per-game verification

- **Sokoban:** generation for all five tiers, equal boxes/targets, no
  start-solved boards, legal forward-solution replay, saves, forged-move
  validation, completion consistency, statistics, challenge capability and beta
  rotation exclusion. Browser coverage includes keyboard/D-pad/swipe, undo/reset,
  motion, theme palettes, reader mode, Dutch copy, responsive viewports, seed
  replay and daily challenges.
- **Sudoku:** deterministic generation, rules, historical saves, level/pack
  presentation facts, pause-aware hint cooldowns, seed descriptors and share
  codes. Browser coverage includes worker Quick Play, number pad/tools,
  undo/redo, reset confirmation, conflicts, Share/Play Seed, the platform hint
  panel's stages/cooldown/focus/accessibility/reader/reduced-motion behavior and
  pack progression.
- **Nonograms:** Classic/Color clue derivation, touching colors and same-color
  gaps, format 2 saves, Color hints, deterministic Color generation, separate
  Classic/Color boards, Painted Aviary verification, runtime helpers, saved hint
  state, paused cooldowns, presentation facts, conditional Quick Play fields and
  beta content. Browser coverage includes seed review, pack progression, hint
  policy, Game settings, localization, offline package playback and the old
  download-cache migration.
- **2048:** deterministic replay, milestone, score/time boards, Auto Solve,
  history/save compatibility. Browser coverage includes Pause/Resume, the
  completed inactive board, milestone celebration and continued play,
  seed-free preparation, no 2048 History or seed surfaces, light/dark surfaces,
  daily challenges, presentation facts, result actions and offline restore.
- **Zip:** measured tiers, generator/solver proofs, next-step hints and
  pause-aware cooldown, save/rules/generator compatibility, seed codes and pool
  reporting. Browser coverage includes drag/pointer behavior, Reset, Share,
  Auto Solve, guide demos, offline restore and daily challenges.
- **Minesweeper:** seed codes, first-click relocation, calculated difficulty,
  save replay and presentation facts. Browser coverage includes Pause/Resume,
  Share, Auto Solve, no Reset, seeded Quick Play, Play Seed, the `Flags` fact,
  daily challenges and offline restore.
- **Tap Three:** game contract, deterministic Quick Play level, save
  validation, completion on the third tap, Save/Restore, Pause/Resume, Auto
  Solve, disabled controls after completion and test-only visibility. The
  test-environment smoke exercises normal completion and Auto Solve in the
  browser.

Each game's focused browser script documents its own database variable and
optional port; the combined runner supplies them automatically. The browser
suite exercises historical saves, shared seed codes, pack revisions, save/seed
compatibility and the beta console path alongside the current flows.

## Shared surfaces and accessibility

- **Hint panel and trigger:** `tests/sudoku-smoke.mjs` and
  `tests/nonograms-smoke.mjs` drive the platform panel in the host document,
  including covered-chrome inertness, host-panel focus and Escape, 200% text,
  short viewports, reader/reduced-motion behavior, accounting, cooldown, frozen
  open hints and persistence. The localization smoke locates the panel, dots and
  close in the host document.
- **Result sheet:** complete a run and confirm that only the primary measurement
  is visible during the platform celebration, that the sheet expands at the
  animation handoff, and that X closes the dark modal layer and leaves a compact
  tappable score while the finished game's Back and Share stay usable. Reopen
  from the compact sheet and check the context buttons: New game in random play,
  To pack on a pack level, Show Challenges in a daily challenge, Back to menu and
  Leaderboard. Check the compact hold with no celebration, offline and
  unavailable leaderboard states, zero to four metrics, a missing title's
  default, reader mode, reduced motion, 200% text and the 2048 mid-run
  milestone pause. A finished-challenge review shows the final board without a
  result sheet. No game renders its own result panel.
- **Leaderboards:** with two players and an admin, complete two Quick Play seeds
  and a pack level; confirm difficulty and pack boards, the seed Play action,
  the per-exact-puzzle cooldown, admin removal and the once-only notice,
  **All records**, the pack aggregate and mobile layouts. For 2048 confirm the
  early **Time to 2048** board while the run is unfinished and the **Score**
  board after game over, with no seed chip or exact-board replay. Run the
  standalone suite with `AVIARIUM_TEST_URL`, `AVIARIUM_TEST_ADMIN`,
  `AVIARIUM_TEST_PLAYER`, `AVIARIUM_TEST_PLAYER2` and
  `AVIARIUM_TEST_DATABASE_URL`.
- **Navigation and shell:** check the desktop sidebar and phone header/bottom
  bar, gameplay full-screen layout, Back returning to the screen that opened the
  game, deep-link parents, Back waiting for the final checkpoint and local
  persistence (never network sync), Back never opening or resuming a level, an
  untouched attempt staying out of Continue, and the result sheet's progression
  actions. Confirm retired Studio URLs return 404 and no Studio entry appears.
  The test-environment smoke deliberately delays IndexedDB persistence, presses
  Back immediately after a move, and checks that navigation waits and the save is
  present in local storage.
- **User-facing copy:** confirm no idle or unsolicited in-play feedback line, no
  explanatory difficulty/scoring prose outside requested guide content and no
  raw message keys.
- **Visual and responsive:** check light/dark palettes, 320/360/390 px phone
  portrait, landscape, tablet, desktop and ultrawide widths, 200% text, reader
  mode, reduced motion, focus order, touch targets and no horizontal overflow.
  Browser isolation and import checks do not prove visual consistency; shared
  controls and states are verified through component/integration tests and
  targeted browser checks.

## Manual and release checks

For a local Compose smoke, use a disposable deployment and the Playwright
layout above. Use `node tests/smoke.mjs` directly only with its documented
environment variables. Use `npm run seed:leaderboards` with `AVIARIUM_TEST_URL`
and `AVIARIUM_TEST_DATABASE_URL` (plus optional `AVIARIUM_SEED_USERS`,
`AVIARIUM_SEED_PER_BOARD`, `AVIARIUM_SEED_DAYS`, `AVIARIUM_SEED_RANDOM` and
`AVIARIUM_TEST_COOKIE`) to fill a disposable instance through the real API with
varied posting dates. `npm run test:oidc` and `npm run test:localization` use
their own disposable database variables.

Before a household deployment, verify real Pocket ID sign-in and sign-out, User
and Admin permissions, shared built-in pack levels and grades across accounts,
and offline installation/play on iOS and Android. Restore a backup into a
temporary database and check the relevant published level, save and completion.
Browser storage is device-dependent; test download, airplane mode and reopen on
the actual devices.

Beta graduation is checked by the leaderboard smoke: after
`graduate_game_to_stable('game', version)`, the game's saves, completions and
leaderboard rows (including Challenge standings) are removed; an older
cartridge version and a beta-era completion are rejected without restoring a
save or posting to the stable boards, and a stable-era completion posts
normally. A real graduation must bump the game's manifest `packageVersion`
above every beta package version before recording the release boundary. The
application never calls the graduation function automatically; an explicit
operator/migration call is required.
