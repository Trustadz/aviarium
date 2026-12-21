# Cartridge migration Phase 3 verification

Status: Phase 3 implementation verification. The work is on branch
`agent/cartridge-phase3` in `worktrees/cartridge-phase3`, based on `main` at
`c70d457`, and a pull request is open for product-owner review. Phase 4 has
not started. The record includes the owner-review rounds for game-route
theming, removal of preparation previews, the installed-PWA preparation path,
navigation and reload restoration, and the test-environment refresh.

## Environment

- Linux development VM, Node v24.22.3, npm 11.19.1.
- Google Chrome 159.0.8154.107, headless for automated runs.
- PostgreSQL 15.20 disposable container, separate per-test databases.
- Production build from this worktree: `dist/web`, `dist/apps/server` and
  `dist/cartridges`.

## Commands and results

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed, no diagnostics. Runtime `.tsx` files are now included in the check. |
| `npm test` | 348 tests passed, 0 failed. |
| `npm run cartridges:generate` | Passed: generated registry, game metadata and runtime theme CSS written. |
| `npm run cartridges:check` | Passed: generated registry current for all six games. |
| `npm run build` | Passed: cartridge check/build, Vite production build and server TypeScript build. |
| `npm run architecture:check` | Passed: 255 files, 1,249 imports. |
| `npm run changelog:check` | Passed: 34 fragments valid. |
| `npm run test:browser` | Full suite passed. |

The browser suite ran with
`AVIARIUM_CHROMIUM=/usr/bin/google-chrome` and
`AVIARIUM_BROWSER_TEST_DATABASE_URL` pointing at the disposable PostgreSQL
server. It creates and drops its own databases. The run covered the existing
pack migration, OIDC, localization, beta test-environment, smoke, leaderboards,
challenge and platform-fixture tests, plus the Sokoban, cartridge-isolation and
cartridge-runtime tests. The Sokoban and browser checks are described below.

## Focused evidence

### Approved preparation mechanism

- `packages/game-sokoban/src/runtime.test.ts` verifies that existing approved
  level data is reused without regeneration, raw seeds and seed codes generate
  with the supplied version and board options, a player board override wins,
  random Quick Play creates a new seed, unsupported versions and invalid options
  fail, and guide demos resolve their fixed content.
- `packages/cartridge-runtime/src/protocol.test.ts` covers protocol v2, the
  `prepared` message, its seed-review-only guard and the extended `seedInput`.
- `apps/web/src/cartridge-preparation.test.ts` verifies that an existing level
  goes straight to gameplay/review and only a missing level starts runtime
  preparation.
- `apps/web/src/cartridge-host.test.ts` verifies that an older compatible
  cached package requests the preferred current package, a current package does
  not download again, and a corrupt current generation falls back safely.
- `apps/server/src/sokoban-game.test.ts` verifies that the server derives the
  generation descriptor from the supplied level and resolves it without trusting
  a browser-side descriptor.
- The existing rejected-save smoke check preserves the raw quick-play descriptor
  for beta retirement while using the server-derived descriptor for runtime
  levels.

### Browser verification

`tests/sokoban-smoke.mjs` passed. It covers:

- the shared Quick Play menu and Difficulty form;
- gameplay controls, keyboard, touch, swipe, reset, undo and result timing;
- invalid, wrong-game, unsupported-version and invalid-option seed codes;
- headless seed preparation with no board preview, board settings, board
  override and Start puzzle;
- no Quick Play preparation preview while the game is preparing;
- the game menu, game page frame and runtime sharing the game surface in dark
  mode, with the Library remaining on the Aviarium theme;
- borderless top-bar action buttons;
- immediate Back, repeated Quick Play after Back, and leaving the game menu
  while Quick Play prepares without opening the puzzle later;
- shared-code replay, the result sheet over the still-visible board/header
  (transparent overlay) and server-backed result standings;
- the full leaderboard board with the player's declared Difficulty, Moves,
  Pushes and Undos annotations;
- all three isolated guide examples, including blocked-push animation and swipe
  handling.

`tests/cartridge-runtime-smoke.mjs` passed its test-environment and production
flows: package, shell, pause, reset, share, worker, new game, offline restore,
queued sync and production non-exposure. Its flows also check that the runtime
page uses the game surface, the game stage is transparent, and the top-bar
action buttons are borderless. `tests/cartridge-isolation.mjs` passed
the sandbox, CSP, storage, worker, asset, popup, navigation and cross-runtime
probes. The existing smoke, leaderboard, challenge, platform-fixture,
localization, OIDC, download, local-play and beta tests also passed.

A persistent Chromium profile was also used to simulate a reload: the test
user, a saved Sokoban attempt, and the beta-game preference all survived a
reload and appeared without interaction. The browser suite uses desktop
Chromium. It does not replace an installed-PWA device check.

### Development package serving

`npm run dev` ran `predev` (cartridge generation and package build) and the Vite
development server. A Playwright check opened the Sokoban Quick Play runtime and
the guide examples through the served package metadata and verified cache
download path with no browser console errors. This was a manual check, not a
separate automated suite test.

## Verification-driven fixes

- Preserved the raw quick-play descriptor for beta retirement so older
  Minesweeper saves still receive the intended `level_version_retired` response,
  while runtime-generated levels use the server-derived descriptor.
- Wrapped runtime init and command handlers so a synchronous seed-preparation
  failure becomes a protocol error instead of an uncaught page error.
- Passed platform labels as templates rather than formatting placeholder messages
  without values; this removed the missing-value errors in development and kept
  runtime substitution correct.
- Added runtime `.tsx` files to TypeScript checking and fixed the two
  parameterless React 19 `useRef` declarations it exposed.
- Guarded the seed-review summary against an empty unloaded state and passed the
  required translate prop to the runtime guide board.
- Made the seed-review preparation host headless (clipped, offscreen and inert)
  and removed both the seed-review and Quick Play board previews; the platform
  button shows the preparing state.
- Buffered `prepared` in the host until the runtime's ready message is verified,
  sent the runtime ready handshake before prepared, and added a preparation
  timeout so a missing prepared report becomes an error.
- Made the package loader prefer the current generation with a bounded update
  request and a safe fallback to the older compatible package; this targets the
  installed-PWA stale-package path.
- Restored the game surface on the game menu, game page frame and runtime after
  the transparent experiment exposed the default white iframe canvas. The
  platform app shell takes the game palette inside a game route; the Library
  keeps the Aviarium theme. The top-bar action buttons are borderless.
- Made Back immediate, cancelled pending opens when navigation changes, stopped
  the level cache write from blocking opening, and added an all-up preparation
  timeout.
- Made the Library wait for local sessions and preferences before rendering and
  merged the full stored preference record after updates, so a reload does not
  show an empty Library or reset the beta preference.
- Made the server reload `index.html` when it changes, so a rebuilt preview no
  longer serves an old shell whose asset hashes have been removed.
- Added a test-mode manifest, red TEST icon/favicon and Apple touch icon, the
  “Aviarium Test” home-screen name, and the test logo in the app header; the
  production manifest and logo are unchanged. The browser smoke asserts both
  the test and production wiring.

## Preview

A production-build, test-mode preview server was started from this worktree on
the VM's loopback test port with a disposable database. Its local
`/health/ready` endpoint returned `{"status":"ok"}` and the game route returned
HTTP 200. The test-role endpoint returned HTTP 204 with the configured public
HTTPS origin, so the test-mode flow is configured for that origin.

The public HTTPS test route was initially serving a stale cached index after a
rebuild: the server cached its first `index.html`, and the old asset hashes no
longer existed. The server now reloads the index when the file changes. A
fresh browser at the public test origin loaded the current shell and game
theme with no console errors. The exact `file:///` message reported by
the owner was not reproduced in a fresh browser; an installed PWA or old service
worker may still hold the previous shell and should be refreshed or cleared.
Preview addresses remain out of committed files.

When opened directly on the VM loopback, the page showed the test-mode login
gate instead of the test user because the configured origin is the public HTTPS
origin. Use the public test URL for the owner review. The running preview
serves the current build; an installed PWA must reload/update its app shell and
verified package to receive these changes.

## Not verified / limits

- No real-device pass was run in this VM session. The owner reported the
  Android installed-PWA and desktop manual pass good. A partial iPhone PWA
  happy-path pass was good apart from the fixed result-sheet overlay; the full
  PWA-specific iPhone checklist remains outstanding.
- The Android installed-PWA Quick Play hang was not reproduced in this VM.
  The fix is covered by host/package tests, the production/offline browser flows
  and the prepared timeout; the owner's Android retest was good. The iPhone PWA
  happy path was good; the full PWA-specific pass is still outstanding.
- The public test route was verified in a fresh browser; an installed PWA may
  still hold its previous shell/service worker and need to be refreshed or
  cleared.
- BOOX remains deferred by the owner from the Phase 2 gate.
- No new performance or memory baseline was measured for Phase 3; the Phase 2
  measurements remain the recorded baseline.
- The other five games remain on their legacy browser adapters, and the final
  cleanup phases remain scheduled. No Phase 4 work was started.
