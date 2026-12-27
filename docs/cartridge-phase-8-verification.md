# Cartridge migration Phase 8 verification

Status: **Phase 8 (Minesweeper) is implemented locally on branch
`agent/cartridge-phase8` and awaits product-owner preview, review and approval;
it is not pushed or merged.** The branch starts from `main` at `505e99d` (Phase
7 merged through PR #115 on 2026-12-27; Phases 1–7 and the platform-owned
strategic hint panel are complete and merged). This record covers the
implementation and verification for the Minesweeper migration.

## Environment

- Date: 2026-12-27.
- Branch: `agent/cartridge-phase8`.
- Node: v24.22.3.
- Browser: system Chrome through Playwright (`AVIARIUM_CHROMIUM=/usr/bin/google-chrome`), desktop Chromium checks against the production build.
- Database: disposable PostgreSQL 15 containers for the final test run (`127.0.0.1:32771`) and the public HTTPS preview (`127.0.0.1:32770`); the browser runner created and dropped its own isolated databases.
- Verification used the production Vite build, the built cartridge packages and the actual service worker for the product flows.

## Required commands

| Command | Result |
| --- | --- |
| `npm run typecheck` | Passed. |
| `npm test` | Passed: 462 tests, 0 failures. Includes the unchanged Minesweeper rules, difficulty, generation, save, validation and leaderboard tests; the new Minesweeper runtime helper tests (seed preparation, server materialization identity, share codes, save restore, fresh new-game seeds and the Flags fact); the Zip runtime helper tests and generated rating-tier metadata test from Phase 7; the cartridge contract, boundary, theme, guide and changelog tests; and the platform regression suite. |
| `npm run build` | Passed: cartridge packages, Vite web build and server TypeScript build. |
| `npm run cartridges:check` | Passed: registry current for sudoku, nonograms, 2048, zip, minesweeper and sokoban. |
| `npm run architecture:check` | Passed: 280 files and 1237 imports. |
| `npm run changelog:check` | Passed: 41 fragments valid. |
| `npm run test:browser` | Passed with exit code 0 on the final build. The runner created and dropped isolated databases for OIDC, localization, signed-in smoke, leaderboards, challenges, the platform fixture, Sokoban, Sudoku, Nonograms, 2048, Zip, cartridge isolation and cartridge runtime. The production smoke and the beta test-environment smoke include the final Minesweeper runtime checks. |

The production smoke drives a Minesweeper Quick Play board through long-press
flagging, Share code generation, Pause/Resume, the preserved window-blur pause,
absence of Reset, a mine-hit loss, the shared result sheet and the guide example
(including Flag mode and Reset example) in a guide-demo iframe. The beta
test-environment smoke opens a Play Seed code, confirms the prepared level and
difficulty, runs Auto Solve, completes a winning result and checks the `Flags: 0`
leaderboard annotation. The browser suite's shared runtime smoke also covers the
test/production Auto Solve distinction and cached-package offline restore for
the shared runtime mechanism.

## Minesweeper package

- Package version: 2.
- Contract version: 3; supported contracts: [3]; package format: 1.
- Modes: gameplay, review, seed-review, guide-demo.
- Workers: none (synchronous deterministic generation).
- Generation: `a3968b080f7605d4`.
- Built package files: `main.js` (372,443 bytes) and `style.css` (15,440 bytes),
  with no declared resources.
- These details are also recorded by the build output and
  `dist/cartridges/cartridges.json`.
- The runtime CSS bundles the manifest palette, the legacy game-page colours,
  board/flag/mine variables, reader and reduced-motion rules, guide demo and
  document/page packing. The platform generated theme CSS includes Minesweeper
  from its manifest palette.

## Shared platform changes

Minesweeper uses the generic runtime seed-pool selection and reporting path
introduced with Phase 7. The build-generated runtime metadata exposes its ordered
rating tiers, and the shared Quick Play and Play Seed screens warm, select and
report pool seeds through the existing runtime preparation input and shared pool
helpers. No new pool helper, game-id branch or game-specific pool route was
added for Phase 8.

The only platform-level change specific to removing Minesweeper's legacy surface
was removing the now-unused compact legacy share prop from `main.tsx` and its
frozen game-id branch exception. The runtime's preserved window-blur pause is
routed through the existing `controlRequest('pause')`; a brief deferral lets a
platform pause, share, Auto Solve or leave command cancel the browser blur that a
pointer click on platform chrome produces. The shared result sheet, gameplay
header, page shell, standard controls, dialogs, hint-free platform panel and
service worker are unchanged. No shared design-system change was needed.

## Known presentation differences and verification gaps

- The shared gameplay header replaces the legacy heading and score cards. Time
  is the shared timer and Mines left is the shared score slot with the game's
  **Mines** label. The legacy navigation, pause panel, Auto Solve button and
  Reset control are replaced by the platform top bar and paused state.
- The legacy game-owned leaderboard tag ("No flags" or the flag count) is
  replaced by the declared `Flags: N` completion fact. Historical rows without
  the fact keep their stored shape.
- History and other shared surfaces use the shared elapsed-time detail instead
  of the legacy "Cleared in" prefix.
- The manifest surface token carries the legacy game-page colours (`#f4edf7`
  and `#20172a`) so the play surface and game page keep their existing light/dark
  backgrounds. Shared cards on that game theme use the same surface token,
  matching the Phase 6 treatment.
- Play Seed is the platform-owned intake screen with no board/option editor;
  sender options are ignored and the receiving player's settings are captured
  when the attempt starts. Share remains available and uses an `AVS1.` code.
- Automated verification is desktop Chromium against the production build. No
  new Android/iOS installed-PWA device pass is claimed for Phase 8; the Phase 2
  device gate and the shared package/offline mechanism remain the PWA baseline.
  The preview uses the configured public HTTPS test origin (`aviarium-test`), as
  cartridge packages require a secure context. The preview URL is shared in the
  handoff message and is not committed.
- Minesweeper's Daily Challenge browser flow is not separately automated in this
  branch. Challenge generation, tier-pool draw/fallback and result validation
  are covered by the server challenge tests, and the generic challenge browser
  suite covers the shared challenge lifecycle. The Phase 8 report includes the
  manual Daily Challenge scenario.
- Minesweeper-specific History/Continue and offline package-reopen steps are
  included in the manual checklist. The shared runtime package, service-worker
  cache and offline restore mechanisms are covered by the 2048 and generic
  cartridge-runtime browser checks.
- The sandbox emits the existing focus-without-user-activation console message
  when a runtime attempts initial board focus during load; the game remains
  operable by tabbing or clicking into the board. This is shared sandbox
  behavior, not a Minesweeper exception.

## Preview

A production-build, test-mode preview is running from this worktree against a
disposable database (`aviarium_phase8_preview`) at the configured public HTTPS
test origin (`aviarium-test`) on the relay's VM port 4320. The preview URL is
shared in the handoff message and is not committed. `/health/ready` returned
`{"status":"ok"}` and the public package catalog served Minesweeper generation
`a3968b080f7605d4` (version 2, contract 3). A browser probe confirmed the secure
context, the Minesweeper menu and Quick Play, the shared header and top bar, no
Reset, the 81-cell Easy board, an `AVS1.` Share code, resume after closing Share,
Auto Solve completing with Board cleared!, and the cached package entry
`aviarium-game-minesweeper-a3968b080f7605d4`. The probe's only console message is
the shared sandbox focus-without-user-activation message. The preview remains
running until the approved PR is published.

## Remaining work

- Phase 8 awaits product-owner preview, review, approval and explicit permission
  to push; it is not pushed or merged.
- Phase 9 cleanup and final enforcement remains outstanding and is not started by
  this branch.
