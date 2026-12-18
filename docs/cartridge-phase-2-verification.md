# Cartridge migration Phase 2 verification

Status: Phase 2 implementation verification record. The work is on branch
`agent/cartridge-phase2` in `worktrees/cartridge-phase2`, based on `main` at
`056ac6c`. The owner has confirmed the mandatory Android and iOS installed-PWA
gate and approved Phase 2 on 2026-12-18. The approved branch is committed
locally; the push and draft PR are pending because GitHub authentication is
invalid. Nothing has been merged or published, and Phase 3 has not started. BOOX is
out of scope for this gate by owner decision for now.

## Environment

- Linux development VM, Node v24.22.3, npm 11.19.1.
- Google Chrome 159.0.8154.107, headless for automated runs.
- PostgreSQL 15.20, disposable per-test databases.
- Production build from this worktree (`dist/web`, `dist/apps/server`,
  `dist/cartridges`).

## Commands and results

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed, no diagnostics. |
| `npm test` | 333 tests passed, 0 failed. |
| `npm run architecture:check` | Passed: 247 files, 1,207 imports. |
| `npm run cartridges:check` | Passed: generated registry current for all six games. |
| `npm run cartridges:build` | Passed: Sokoban self-contained package built. |
| `npm run build` | Passed: cartridge check/build, Vite production build and server TypeScript build. |
| `npm run changelog:check` | Passed: 32 fragments valid. |
| `npm run test:browser` | See the full-suite result below. |

The browser suite ran with
`AVIARIUM_CHROMIUM=/usr/bin/google-chrome`,
`AVIARIUM_BROWSER_TEST_PORT=4184` and
`AVIARIUM_CHALLENGE_TEST_PORT=4188` (the defaults 4183/4184 were not free in
this environment). It creates and drops disposable PostgreSQL databases.

Full-suite result: **passed**. The run covered the existing pack, OIDC,
localization, beta test-environment, smoke, leaderboards, challenge and
platform-fixture tests plus the new isolation, Sokoban runtime and cartridge
runtime tests. The suite was rerun after the review-round fixes and passed
again, including the added Nonogram hero and dark/stacked top-bar assertions. The
final markers included:

```text
Passed Sokoban runtime controls, seed replay, result and guide.
Cartridge isolation probes passed: sandbox, CSP, storage, workers, assets, and unauthenticated self-navigation.
Cartridge runtime test-environment flow passed: shell, package, pause, reset, share, worker, new game, offline restore, queued sync.
Cartridge runtime production flow passed: no test completion and normal runtime shell.
```

An earlier full-suite run failed only because the existing Sokoban smoke test
still expected the legacy player in the main document. That test was updated to
exercise the runtime iframe and platform Reset while preserving its animation,
gesture, seed, result and guide checks, then the full suite was rerun. No test
was skipped, weakened or bypassed.

## Phase 2 focused evidence

### Unit and contract tests

- `packages/cartridge-runtime/src/protocol.test.ts` passes. It covers protocol
  schemas, instance/attempt binding, duplicate and stale sequence rejection,
  mode and command restrictions, test-mode and package compatibility failures,
  invalid payloads and resource data URLs.
- `packages/cartridge-sdk/src/boundary.test.ts` passes. It covers the new
  game-runtime UI classification: React or other framework libraries are
  allowed in the declared runtime directory, platform and legacy-UI imports are
  rejected, framework-free game logic cannot import its own runtime or legacy
  UI, and indirect/re-export routes are checked. The boundary check also reports
  the game-package-to-UI cases.
- `packages/cartridge-sdk/src/repository.test.ts` passes, including the resolved
  theme-token check that rejects unresolved `var(...)` in platform palette data.
- `apps/web/src/cartridge-host.test.ts` passes. It verifies package integrity,
  prefers the current generation, falls back to an older verified compatible
  package after a corrupt current package, and refuses incompatible or missing
  packages.
- `apps/web/src/presentation-facts.test.ts`, the game presentation tests and
  the generated-registration checks pass with the rest of `npm test`.

### Isolation fixture

Command:

```sh
AVIARIUM_CHROMIUM=/usr/bin/google-chrome node tests/cartridge-isolation.mjs
```

Result:

```text
Cartridge isolation probes passed: sandbox, CSP, storage, workers, assets, and unauthenticated self-navigation.
```

The fixture is a deliberately misbehaving runtime loaded into the actual
sandboxed CSP document. It verifies the sandbox attribute and opaque frame,
denied parent/top document and storage access, denied platform style changes,
denied IndexedDB/Cache Storage/service-worker APIs, blocked same-origin and
external fetches, blocked same-origin workers and images, working Blob workers
and data images, blocked popups/top navigation, cross-runtime document isolation
and an unauthenticated self-navigation request that reaches `/api/me` without
the session cookie and receives 401 while the platform's own fetch receives 200.
The documented browser self-navigation limitation is therefore present but does
not preserve platform authentication or grant content access.

### Runtime smoke test

Command (two disposable databases, production build and actual service worker):

```sh
AVIARIUM_CARTRIDGE_TEST_DATABASE_URL=... \
AVIARIUM_CARTRIDGE_PROD_DATABASE_URL=... \
AVIARIUM_CHROMIUM=/usr/bin/google-chrome \
node tests/cartridge-runtime-smoke.mjs
```

Result:

```text
Cartridge runtime test-environment flow passed: shell, package, pause, reset, share, worker, new game, offline restore, queued sync.
Cartridge runtime production flow passed: no test completion and normal runtime shell.
```

The test-environment flow verifies the platform top-bar order and manifest
theme colours, the sandboxed frame and opaque storage, the service-worker shell
and versioned package cache (including declared resources and metadata), a
runtime move creating a platform save, automatic visibility pause, manual pause
stopping time, platform Reset confirmation and same-attempt reset, the Share
payload, the keyboard reset shortcut and dialog, worker-backed test completion,
result/New game integration, a saved attempt after New game, close/reopen
offline restore, offline worker completion, and queued completion sync with the
server-confirmed test environment identity. Test completion uses a known
solvable seed so the worker check does not depend on a random solver result.

The production flow verifies that test completion is absent in production,
reader mode reaches the runtime, Dutch platform labels are used, reduced motion
disables shared-control transitions, and the normal runtime shell still loads.
After the review-round fixes it also asserts the dark runtime page colours and
that every gameplay top-bar control uses the stacked icon-plus-label variant.

The earlier run of this test produced one intermittent offline-AutoSolve timeout
against the random second attempt. The test now uses a deterministic known seed
for the worker-backed attempts; subsequent runs passed. The production flow has
no Auto Solve, as required.

### Sokoban game-specific test through the runtime

Command:

```sh
AVIARIUM_SOKOBAN_TEST_DATABASE_URL=... \
AVIARIUM_CHROMIUM=/usr/bin/google-chrome \
node tests/sokoban-smoke.mjs
```

Result:

```text
Passed Sokoban runtime controls, seed replay, result and guide.
```

The existing game-specific checks were moved through the runtime iframe. The
test verifies the preserved board, six eggs, one galah, phone fit and centering,
the undo button, the platform Reset confirmation, keyboard hold/repeat, live
move/push counts, approach and reverse (galah/egg/shell) animations, blocked
push, board and edge swipe handling, a swipe beginning on the runtime Undo
control moving without clicking Undo, the deterministic seed solve, the delayed
result sheet, Moves/Undos metrics (no Pushes), New game, Back to menu, the
interactive guide demos and the guide practice swipe. The guide and seed
browser bridges remain the pre-existing legacy surfaces; no new game-id branch
was introduced.


## Review-round fixes

The owner's manual reviews on the public HTTPS preview reported the dark-mode,
top-bar, result/save/action and Nonogram issues, followed by a design review of
the top bar, borders, focus rings and offline images. The final behavior is:

- The runtime body receives the game theme class, and the runtime page/root use
  the game page colours. The public preview was checked with the app in dark mode:
  the top bar background was `rgb(59, 46, 48)`, the runtime body and root
  backgrounds were `rgb(42, 34, 36)`, the heading was `rgb(255, 241, 235)` and the
  action controls used the dark theme.
- The platform top bar sits directly on the page background with no panel fill
  or border. Back is the full-size text control; Auto Solve, Reset, Share and
  Pause use the compact stacked icon-plus-small-label controls (Pause uses the
  same treatment as the others). The top gap is 6 px, and the 1 px game-screen
  border is gone. The public preview reported a transparent top bar, four stacked
  action buttons with the same theme background, a 44 px full-size Back, no
  primary Pause, a 6 px top offset and no stage border.
- Pointer/touch interaction sets the runtime input mode and suppresses the board,
  D-pad and Undo focus rings (verified outline `none`). Keyboard input keeps the
  focus ring for accessibility.
- The production shell precache contains the manifest artwork: the public
  preview shell cache held 78 entries including 73 images, and all 18 visible
  Library images loaded after an offline reload. The installed PWA must update
  its service worker to receive the new shell cache.
- **Android real-device finding:** a fully terminated installed PWA reopened in
  airplane mode showed `Site can't be reached`, while the still-open app loaded
  small icons, Resume artwork and the Nonogram hero but not larger Library
  artwork or the game-title mascot. The shell install was all-or-nothing over
  artwork, so one failed image could leave no active worker. The worker now
  installs the boot shell independently, serves app-route requests from the
  shell,
  claims the page, retries missing artwork online and caches artwork on demand.
  The runtime smoke now covers a cold browser close/reopen at `/`, an
  `/index.html` fallback boot, an offline app-route fetch, Library and game-menu
  artwork, and an aborted artwork response. **The owner subsequently confirmed
  the Android cold offline launch now works.**
- **WebAPK cold-start follow-up:** `chrome://serviceworker-internals` and
  `chrome://webapks` showed the manifest start URL and scope matching the public
  origin and the worker `ACTIVATED`, in scope, with a `NOT_SKIPPABLE` fetch
  handler, but the cold offline WebAPK launch still showed
  `Site can't be reached`. The worker now answers non-navigation app-route
  requests as well as navigations. The exact Chrome error code was requested;
  `ERR_NAME_NOT_RESOLVED` would point to Chromium's Safe Browsing real-time URL
  lookup while offline, outside the app's worker.
- **`ERR_FAILED` follow-up:** `ERR_FAILED` points at the worker's own response.
  The worker now aliases the shell under `/`, falls back to any installed shell
  if the active one is incomplete, repairs missing boot assets and artwork on
  online checks, and returns a fallback page if no shell exists. The runtime
  smoke covers the `/` alias and a missing active `/index.html`. The no-shell
  fallback is a safety path; the browser offline emulation does not make the
  worker's own network fetch fail, so that branch is not browser-tested.
- **iOS cold-start session hang:** cold starting the installed PWA on iOS
  exposed a pre-existing bug: the initial `/api/me` request could hang, leaving
  the app on `Checking session…`. The session check now aborts after 4 seconds,
  marks the app offline and falls back to the cached session/offline mode. The
  owner confirmed the iOS cold start now continues after the brief checking
  state; the localization smoke hangs `/api/me` and verifies the Library opens
  from the cached session.
- **Dutch top-bar labels:** the compact runtime bar now uses `Auto oplos`,
  `Reset`, `Delen` and `Pauze`; the unit test asserts the labels.
- The challenge completion sync no longer runs inside the global save chain; the
  runtime result no longer waits for the final checkpoint. The challenge result
  sheet appeared in 903 ms with a deliberately delayed 6 s `/api/progress` POST.
  The result sheet's Back to menu responded, a subsequent Sokoban Auto Solve
  result appeared with no save-progress notice, and New game opened a new
  runtime attempt. Screens that need server state (Challenges, leaderboard,
  challenge review) still await a sync.
- The Nonogram featured hero now matches the classic
  `nonograms-sulphur-crested-cockatoos` cover and not the
  `nonograms-color-aviary` cover.
- The runtime smoke now asserts the dark runtime page, the transparent no-border
  top bar, the full-size Back, the compact action controls, the equal Pause
  treatment, the reduced top gap, the removed stage border, pointer-only focus
  suppression, offline shell artwork, cold offline root/fallback navigation, an app-route fetch,
  the root shell alias, a missing active index served from that alias and
  survival of an aborted artwork response. The smoke suite asserts the Nonogram
  hero cover. The full browser suite was rerun after these changes and passed.

The preview server was restarted so the public origin serves the fixed build.
The installed PWA may need a full close/reopen (or the update prompt) to replace
its old service worker and cached runtime package before retesting.

## Performance record

Method: production build, headless Chrome 159 on the development VM, 1280x900
viewport, test environment, fresh page per measurement. The legacy baseline is
the existing Phase 1 worktree build (pre-Phase-2 Sokoban player); the runtime is
this Phase 2 build. Each warm figure is the median of three fresh pages after
the package or legacy lazy asset is cached. These are browser wall-clock
timings and renderer heap samples, not real-device timings or process RSS. The
ranges are from three runs; the cold value is a single sample per run and more
variable, while the warm medians were stable.

| Measurement | Existing Sokoban player | Phase 2 cartridge runtime |
| --- | ---: | ---: |
| Cold first launch (click to board visible) | 122–246 ms | 501–641 ms |
| Warm launch (median of 3 fresh pages) | 831–867 ms | 295–362 ms |
| Offline package / lazy game asset | 8,460 B lazy player chunk, relying on shared shell/assets | 995,229 B self-contained package |
| Runtime frame JS heap after launch | n/a (no frame) | ~5.7–6.0 MB |
| Main-page `performance.memory` after launch | ~11–13 MB | ~24–29 MB |

Package breakdown: 429,037 B main module, 254,015 B dark board SVG, 283,299 B
light board SVG, 2,088 B Galah sprite, 19,025 B style, 7,765 B worker. The
runtime main module now includes React, the preserved game board/art UI and the
shared runtime/design-system code. The platform shell still carries the legacy
Sokoban chunk, the legacy guide/board UI copies and shared artwork until Phase
3, so the transition temporarily duplicates assets. The main-page heap values
are noisy, GC-dependent and include the platform shell; the separate runtime
frame reported about 5.7–6.0 MB. No production deployment process RSS was measured.
The warm runtime launch was faster than the legacy warm launch in this sample;
the cold runtime launch paid package activation/verification. The baseline is
recorded here for later game phases, with the caveat that real-device
measurements remain part of the installed-PWA gate.

## Preview

The disposable test-mode preview is available at
`https://aviarium-test.moccaserver.com/`. The VM remains behind the host PC's
relay: NPM terminates HTTPS and proxies to the host PC's LAN address on port
4321; the host-PC SSH relay forwards that port to the VM's
`127.0.0.1:4320`. The preview runs with
`PUBLIC_ORIGIN=https://aviarium-test.moccaserver.com`,
`TEST_ENVIRONMENT=true`, `TEST_ENVIRONMENT_ALLOW_LAN=true`,
`LOGIN_ENABLED=false` and database `aviarium_phase2_preview`.

The host-PC relay command is:

```sh
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 \
  -L 0.0.0.0:4321:127.0.0.1:4320 tristan@192.168.122.108
```

The VM loopback preview remains `http://127.0.0.1:4320`.

Preview smoke check: desktop Chromium at the public HTTPS URL confirmed the
service worker controlled the page and the shell cache held 78 entries including
73 images. After a complete browser close/reopen offline, `/` booted the Library
with 10/10 artwork images, `/index.html` booted the app shell, and the Sokoban
game menu loaded 5/5 images including the title mascot. An online
`/api/auth/login` navigation still reached the server (network 404 on the
login-disabled preview), so auth and other server routes are not swallowed by
the shell. The final public preview reported the transparent top bar with the
full-size Back and compact actions. A screenshot is at
`test-results/phase2-preview.png`. These were desktop public-URL checks, not the
real-device gate.

## Manual real-device testing results

The product owner tested the production build as installed PWAs on the public
test environment.

- **Android:** dark/light mode, the platform top bar, borders/focus, offline
  artwork, game start/local generation, airplane mode while open, and full
  termination/reopen offline were exercised over the review rounds. The final
  owner run confirmed the installed PWA cold-starts and plays offline; the
  earlier `Site can't be reached`/`ERR_FAILED` and missing-artwork failures were
  fixed in the service-worker shell path.
- **iOS:** a cold start now briefly shows the session check and then continues;
  the owner accepted this. The Dutch top bar labels fit on one row on iPhone.
- **BOOX:** deferred by the owner for this gate.
- **Final outcome:** the owner approved Phase 2 on 2026-12-18 after confirming
  the Android/iOS blockers were done. Phase 3 has not begun.

## Not verified / limits

- BOOX was deferred by the owner for this gate. The Android and iOS
  installed-PWA gate was owner-confirmed; the automated suite below is not a
  substitute for those device checks. Phase 2 still awaits explicit owner
  approval before push/PR or Phase 3.
- The browser suite is desktop Chromium against the production build. It is not
  an iOS/Android engine test and does not prove installed-PWA persistence across
  a complete app swipe-away.
- Sokoban's remaining non-gameplay surfaces (Quick Play menu generation, Play
  Seed/seed review, guide demo components and the legacy adapter) are Phase 3
  work. No new legacy exception was added; the preview/sample exceptions were
  removed.
- The platform bundle still carries the legacy Sokoban player chunk and the
  legacy guide/board UI copies; the runtime package carries its own game-owned
  copies. That duplication is a transition cost until Phase 3.
- The runtime package and service-worker cache require HTTPS for real-device
  installation. The automated loopback runs use the secure-context exemption.
