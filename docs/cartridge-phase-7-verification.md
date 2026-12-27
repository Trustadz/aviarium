# Cartridge migration Phase 7 verification

Status: **Phase 7 (Zip) is implemented locally on branch
`agent/cartridge-phase7` and awaits product-owner preview, review and approval;
it is not pushed or merged, and Phase 8 has not started.** The branch starts
from `main` at `aadd63e` (PR #113, the merged platform-owned strategic hint
panel). Phases 1–6 and that separate platform hint change are complete,
approved and merged. This record covers the final implementation and
verification for the Zip migration.

## Environment

- Date: 2026-12-27.
- Branch: `agent/cartridge-phase7`.
- Node: v24.22.3.
- Browser: system Chrome through Playwright (`AVIARIUM_CHROMIUM=/usr/bin/google-chrome`), desktop Chromium checks against the production build.
- Database: a disposable PostgreSQL 15 container created for this worktree at
  `127.0.0.1:32768`; the browser runner created and dropped its own isolated
  databases. The combined browser suite ran with
  `AVIARIUM_BROWSER_TEST_PORT=4188` because a pre-existing listener occupied the
  default port 4183 in this environment; the focused Zip smoke used its default
  port 4403.
- Verification used the production Vite build, the built cartridge packages and
  the actual service worker.

## Required commands

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | Passed: 454 tests, 0 failures. Includes the new Zip runtime helper tests, the generated rating-tier metadata test, the Zip save/cooldown tests, all cartridge contract/boundary/theme/guide tests and the changelog tests. |
| `npm run build` | Passed: cartridge packages, Vite web build and server TypeScript build. |
| `npm run cartridges:check` | Passed: registry current for sudoku, nonograms, 2048, zip, minesweeper and sokoban. |
| `npm run architecture:check` | Passed: 278 files and 1248 imports. |
| `npm run changelog:check` | Passed: 40 fragments valid. |
| `npm run test:browser` | Passed with exit code 0 on the final build. The runner created and dropped isolated databases for OIDC, localization, signed-in smoke, leaderboards, challenges, the platform fixture, Sokoban, Sudoku, Nonograms, 2048, Zip, cartridge isolation and cartridge runtime. |
| Focused `tests/zip-smoke.mjs` | Passed against an isolated database on port 4403. It can be rerun after `npm run build` with `AVIARIUM_ZIP_TEST_DATABASE_URL=… node tests/zip-smoke.mjs`. |

The focused Zip smoke covers Quick Play with the platform seed pool, the shared
header/page shell, the platform top bar, the next-step hint and its cooldown
fill, Pause freezing the hint cooldown, Pause stopping active time, Resume
continuing the same attempt and remaining cooldown, platform Reset confirmation
preserving the attempt/elapsed time/hint accounting, test-environment Auto Solve
completing through the result sheet with the board and controls left inactive,
New game starting a fresh attempt at the same measured tier, and offline
package restore. The shared `tests/smoke.mjs` guide, Quick Play, Play Seed,
touch-drag, Reset, result and Game settings sections were adapted to the Zip
runtime and guide frames.

## Zip package

- Package version: 2.
- Contract version: 3; supported contracts: [3]; package format: 1.
- Modes: gameplay, review, seed-review, guide-demo.
- Workers: `zip-quick-play`.
- Construction: `ac079eda6a0242b1`.
- Built package files: `main.js` (407,215 bytes), `style.css` (15,975 bytes)
  and `worker-zip-quick-play.js` (121,384 bytes), with no declared resources;
  544,574 bytes total.
- These details are also recorded by the build output and
  `dist/cartridges/cartridges.json`. The runtime CSS bundles the manifest
  palette, board, line, wall, checkpoint, cooldown and guide styles. The
  platform generated theme CSS now includes Zip from its manifest palette.

## Shared platform changes

The following platform-internal changes use existing manifest, seed-pool,
level and presentation-fact fields and add no contract field:

- Generated game metadata exposes the game definition's ordered `ratingTiers`.
  The generic runtime Quick Play form prefetches those tier lists and selects an
  approved platform pool seed for the selected tier, passing its raw seed
  through the existing runtime preparation `seedInput`. It reports the play and
  keeps the runtime's bundled curated tier board as the no-pool fallback. Games
  without a rated pool are unchanged.
- The generic Play Seed screen reports shared-seed starts through the existing
  seed-pool API for pool-enabled games. Other games are unchanged.
- The Zip-specific cache-floor branch was removed from the shared seed pool; the
  generic cache floor applies to every pool game.
- Zip declares `hintsUsed` as a presentation fact. The existing shared
  presentation-fact and leaderboard-tag renderer shows **Hints used: N** only
  when at least one hint was used. No game-id branch or new fact shape was added.
- No shared design-system change was required. The shared `GameplayHeader`,
  `cds-gameplay-page` shell, control variants, platform-owned strategic hint
  panel and result sheet are unchanged.

## Known presentation differences and verification gaps

- Hints and Show timer moved from the legacy Quick Play menu into the
  platform-owned **Game settings** surface. Existing attempts keep their captured
  settings; new attempts capture the current Game settings.
- The legacy in-play `.zip-stats` Hints counter is gone. The shared header shows
  the active timer when Show timer is on, while hints used remain visible in the
  result-sheet metric and the declared leaderboard presentation fact. The
  shared header replaces the legacy heading/stats cards, matching the other
  migrated games.
- Leaderboard hint annotations now read **Hints used: N** through the declared
  presentation fact. Historical results without that fact show no hint tag;
  stored leaderboard rows are not rewritten, and hints never affect ranking.
- The manifest surface carries Zip's current-release game-page colours
  (`#f2effa` light, `#18152a` dark). Platform surfaces that use the manifest
  surface token, including the game menu, now share those colours, matching the
  earlier runtime migrations. The previous legacy menu surface was lighter.
- Historical generated Play Seed levels keep their stored title. Newly prepared
  and server-materialized levels use the measured tier as title and difficulty,
  so Continue/History detail for some pre-migration Play Seed levels may show
  the stored shape title alongside the difficulty instead of the old tier-only
  label.
- Quick Play pool seeds are regenerated deterministically in the runtime worker
  from the seed rather than reading the pool's stored board content directly;
  the seed-pool content remains stored for the server and other consumers. The
  unit suite covers the curated no-pool fallback; the focused smoke covers a
  normal Quick Play start.
- The focused Zip smoke does not separately render a Zip Daily Challenge in the
  browser. Zip challenge generation, option groups, result interpretation and
  the stable leaderboard wipe history remain covered by the server challenge
  tests and the shared challenge smoke; the generic rendered challenge flow
  remains covered by the existing challenge suite.
- The shared service-worker path migrates a legacy Zip download cache to the
  packaged generation. Its generic legacy-cache migration is covered by the
  Nonograms smoke; a Zip-specific simulated legacy-cache migration was not added.
- Live-region/reader-mode and phone portrait/landscape layout remain covered by
  the shared browser checks and the adapted smoke; the focused Zip smoke covers
  the runtime frame, top bar, controls and offline restore in desktop Chromium.
- Automated verification is desktop Chromium against the production build. No
  new Android/iOS installed-PWA device pass is claimed for Phase 7; the Phase 2
  device gate and the shared package/offline mechanism remain the PWA baseline.
  The Zip smoke does verify packaged offline reopen and restored save playback.

## Preview

A production-build, test-mode preview is running from this worktree with a
disposable database (`aviarium_phase7_preview`) on a separate preview port
through the configured public HTTPS test origin (the same host relay pattern as
Phases 2–6), with `TEST_ENVIRONMENT=true`,
`TEST_ENVIRONMENT_ALLOW_LAN=true` and `LOGIN_ENABLED=false`. `/health/ready`
returned `{"status":"ok"}` locally, at the VM LAN origin, and over the public
HTTPS origin. The public package metadata listed the Zip package generation
`ac079eda6a0242b1` (version 2, contract 3, `main.js` 407,215 B, `style.css`
15,975 B, `zip-quick-play` worker 121,384 B, 544,574 B total).

A browser probe over the public HTTPS origin opened the Zip menu, prepared Quick
Play, rendered the runtime with the shared header (`Quick Play · Medium`), the
platform top bar (`Auto solve`, `Reset`, `Share`, `Pause`) and the board, opened
the Share sheet, and prepared/started the same board through Play a seed,
reporting no page errors. The preview URL is shared in the handoff message and
is not committed here. The preview remains running until the approved PR is
published; manual acceptance steps are in the
[Phase 7 report](cartridge-phase-7-report.md).

## Remaining work

- Phase 7 awaits product-owner preview, review and approval; it is not pushed or
  merged.
- Phase 8 (Minesweeper) and Phase 9 (cleanup/final enforcement) have not started.
