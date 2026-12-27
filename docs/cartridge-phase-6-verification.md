# Cartridge migration Phase 6 verification

Status: **Phase 6 (2048) is implemented locally on branch
`agent/cartridge-phase6` and awaits product-owner preview, review and approval;
it is not pushed or merged, and Phase 7 has not started.** The branch starts
from `main` at `7706b70` (the Phase 5 merge, PR #110). Phases 1–5 are complete,
approved and merged. This record covers the final implementation and verification
for the 2048 migration.

## Environment

- Date: 2026-12-26.
- Branch: `agent/cartridge-phase6`.
- Node: v24.22.3.
- Browser: system Chrome through Playwright (`AVIARIUM_CHROMIUM=/usr/bin/google-chrome`), desktop Chromium checks against the production build.
- Database: a disposable PostgreSQL 15 container created for this worktree at `127.0.0.1:55434`; the browser runner created and dropped its own isolated databases.
- Verification used the production Vite build, the built cartridge packages and the actual service worker.

## Required commands

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | Passed: 435 tests, 0 failures. Includes the 2048 rules, game, contract and Auto Solve tests, the manifest capability propagation test, all cartridge contract/boundary/theme/guide tests, and the changelog tests. |
| `npm run build` | Passed: cartridge packages, Vite web build and server TypeScript build. |
| `npm run cartridges:check` | Passed: registry current for sudoku, nonograms, 2048, zip, minesweeper and sokoban. |
| `npm run architecture:check` | Passed: 274 files and 1243 imports. |
| `npm run changelog:check` | Passed: fragments valid. |
| `npm run test:browser` | Passed with exit code 0 on the final build. The runner created and dropped isolated databases for OIDC, localization, signed-in smoke, leaderboards, challenges, the platform fixture, Sokoban, Sudoku, Nonograms, 2048, cartridge isolation and cartridge runtime. A repeated final build after the feedback edits and documentation updates produced byte-identical `dist/` artifacts in this workspace. |
| Focused `tests/2048-smoke.mjs` | Passed against an isolated database on port 4402. It can be rerun after `npm run build` with `AVIARIUM_2048_TEST_DATABASE_URL=… node tests/2048-smoke.mjs`. |

The 2048 browser smoke covers the menu and capability-driven absence of Play
Seed/Packs/Reset/Share/Hints/Game settings; shared header/page shell; phone
portrait and landscape fit; keyboard and swipe input; pause/resume active-time
behavior; Auto Solve and the completed inactive board; New game; the removed
History destination; score and time leaderboards without seed chips or
exact-board replay; a near-goal historical save that reaches 2048 with the milestone
celebration and continued play; restore without repeating the celebration; the
early Time to 2048 result and later Score result; a 2048 Daily Challenge start
and completion; presentation facts; and offline package restore.

`tests/smoke.mjs` Continue/sync and guide sections were adapted to the 2048
runtime and guide frames. `tests/leaderboards-smoke.mjs` was updated for the
seed-free 2048 leaderboard responses and browser rows while retaining the
same-seed posting, early time-board, backfill and moderation checks. The
shared challenge smoke still covers Sudoku and Nonograms; 2048 challenge
start/completion is covered by the focused 2048 smoke.

## 2048 package

- Package version: 2 (prepared-level handoff).
- Contract version: 2; supported contracts: [2]; package format: 1.
- Modes: gameplay, review, seed-review, guide-demo.
- Workers: none (synchronous deterministic generation).
- Construction: `b3744c46aa9a870e`.
- Built package files: `main.js` (352,573 bytes) and `style.css` (21,875 bytes),
  with no declared resources.
- These details are also recorded by the build output and
  `dist/cartridges/cartridges.json`.
- The runtime CSS bundles the manifest palette, board/tile variables, reader
  and reduced-motion rules, guide demo and document/page packing. The platform
  generated theme CSS now includes 2048 from its manifest palette.

## Shared platform changes

The following platform-internal changes were required by the 2048 seed-surface
removal, History removal and Daily Challenge seed delivery. They use existing
manifest and level fields and add no contract field:

- The manifest `seedSharing` capability is passed to the server `ServerGame` and
  browser `WebGame`. Server leaderboard standings/records/board windows/result
  contexts and shared UI omit seed codes and generated-level exact-board replay
  when it is false. Stored seed data stays internal; games with the capability
  keep their existing behavior.
- Runtime History support now follows the presence of the manifest `history`
  menu action instead of being enabled unconditionally. 2048 omits the action,
  so its menu destination and route are removed without a contract change. The
  shared History feature and other games are unchanged.
- Challenge slot level views include the stored seed and generator version
  through the existing optional `GameLevel` fields. This lets deterministic
  runtimes reproduce ongoing gameplay during a challenge; challenge standings
  still expose no seed code or exact-board replay.
- No shared design-system change was needed. The shared `GameplayHeader`,
  `cds-gameplay-page` shell, control variants, result sheet and hint component
  are unchanged.

## Known presentation differences and verification gaps

- 2048 no longer offers a History destination. Completed saves remain in
  Continue and their results remain on the leaderboards; the shared History
  feature is unchanged for the other games. This removes the legacy History
  detail gap rather than adding a game-specific History bridge.
- The gameplay header uses the shared current-score presentation instead of the
  legacy Score/Best cards. The documented no-timer display is preserved; active
  time is still recorded and pause-aware. Personal best remains in the
  result-sheet comparison and leaderboard.
- The light and dark game backgrounds use the current-release game-page colours
  (`#f3e7c8` and `#1f1710`). The focused smoke asserts the light platform and
  runtime surfaces.
- Auto Solve is a deterministic test-completion direction cycle, not a solver
  strategy and not a way to reach 2048; the milestone is verified through a
  deterministic near-goal saved fixture and a real merge. The shipping UI has no
  seed intake, so a manual milestone run requires playing to 2048 or using the
  test fixture described in the report.
- Automated verification is desktop Chromium against the production build. No
  new Android/iOS installed-PWA device pass is claimed for Phase 6; the Phase 2
  device gate and the shared package/offline mechanism remain the PWA baseline.
  The 2048 smoke does verify packaged offline reopen and restored save playback.
- The 2048 Daily Challenge is covered through the generic challenge endpoints
  and result validation; a full rendered 2048 challenge run through the browser
  challenge UI is not separately asserted (the generic challenge flow remains
  covered by the existing challenge smoke and the 2048 runtime is covered by the
  focused smoke).

## Preview

A production-build preview was started from this worktree against a disposable
test database (`aviarium_phase6_preview`) on a separate preview port, using the
configured public HTTPS test origin (the same host relay pattern as Phases 2–5)
with `TEST_ENVIRONMENT=true`, `TEST_ENVIRONMENT_ALLOW_LAN=true` and
`LOGIN_ENABLED=false`. `/health/ready` returned `{"status":"ok"}` both locally
and over the public HTTPS origin. The public package metadata listed the 2048
package generation `b3744c46aa9a870e` (version 2, `main.js` 352,573 B,
`style.css` 21,875 B, 374,448 B total). A browser probe over the public HTTPS
origin opened the 2048 menu, prepared Quick Play, rendered the runtime with the
shared header, score and Pause/Auto Solve top bar, and reported no page errors.
The preview URL is shared in the handoff message and is not committed. The
preview remains running until the approved PR is published; manual acceptance
steps are in the [Phase 6 report](cartridge-phase-6-report.md).

## Remaining work

- Phase 6 awaits product-owner preview, review and approval; it is not pushed or
  merged.
- Phases 7 and 8 and the Phase 9 cleanup/final enforcement have not started.
