# Cartridge migration baseline

Status: Phase 1 inventory. This records the repository as it was on the merged
Studio-removal baseline (main `488cce5`, pull request #104), before Phase 2
changes the runtime. It is evidence for the Phase 1 data contracts, not a
description of the final architecture. The approved architecture is
[the migration specification](cartridge-architecture.md).

Post-baseline note: this remains the Phase 1 inventory. Sokoban, Sudoku,
Nonograms, 2048, Zip and Minesweeper have since migrated to packaged runtimes
(Phases 3–8), and 2048's user-facing Play Seed and seed-sharing surfaces were
removed in Phase 6. The tables below describe the pre-Phase-2 repository, not
current behavior.

## Registration and ownership today

Each shipped game has an executable shared `GameDefinition` in
`packages/<game>/src/game.ts`, a browser adapter in `apps/web/src/*-web.tsx`,
and a server registration through
[cartridge-adapters.ts](../apps/server/src/cartridge-adapters.ts). Phase 1 adds a
data-only manifest at `packages/<game>/cartridge.manifest.json`, generated
registration, and game-owned locale resources. The executable adapters remain
behind the registration boundary while players are still platform components.

The shipped games are Sudoku, Nonograms, 2048, Zip, and the beta games
Minesweeper and Sokoban. `packages/game-fixture` is a test-only third game.
Studio authoring and tags have already been removed from this baseline.

| Game | Package | Definition | Browser adapter | Server adapter |
| --- | --- | --- | --- | --- |
| Sudoku | `packages/sudoku` | `src/game.ts` | `sudoku-web.tsx` | shared adapter map |
| Nonograms | `packages/nonograms` | `src/game.ts` | `nonograms-web.tsx` | shared adapter map |
| 2048 | `packages/game-2048` | `src/game.ts` | `twenty48-web.tsx` | shared adapter map |
| Zip | `packages/game-zip` | `src/game.ts` | `zip-web.tsx` | shared adapter map |
| Minesweeper | `packages/game-minesweeper` | `src/game.ts` | `minesweeper-web.tsx` | shared adapter map |
| Sokoban | `packages/game-sokoban` | `src/game.ts` | `sokoban-web.tsx` | shared adapter map |

## Shared surfaces and game-provided data

| Surface | Aviarium owns | The game supplies today | Phase 1 state |
| --- | --- | --- | --- |
| Library and cards | Layout, card body, actions, ordering | metadata, `cardArt`, `appIcon`, `darkAppIcon`, beta | manifest-derived |
| Library Hero | Featured carousel, layout, copy | `wideArt` variants, hero artwork, fallback cover | manifest artwork; marketing slide ids still platform data |
| Continue | Row, scroll, removal, navigation | `continueArt`, `continueLabel`, `resultDetail`, `progress`, preview content | still adapter/preview code |
| History | List, dates, replay action | level title, pack detail, result detail, preview content | still adapter/preview code |
| Game menu | Layout, navigation, destinations | Quick Play/new-game form, option controls, `playOptions` | menu forms still executable adapters; options are now manifest data |
| Guides | Page chrome, navigation, typography, demo host | structured sections, demo components, intro | sections and demo ids manifest-driven; demo components remain adapters |
| Seed review / Play Seed | Review screen, seed sheet, validation shell | parser, allowed versions, field schema, generator, summary, rating hooks | still `WebGame.seed` adapters |
| Packs | Catalog, chapters, trail, publication, artwork | pack presentation labels, built-in packs, level materialization, beta predicate | still adapters; manifest declares packs capability |
| Leaderboards | Tables, boards, cooldown, moderation, exact-board replay route | board key, annotations (`tags`), exact-start digest | still adapters |
| Result sheet | Layout, animation, actions, comparisons | data-only result submission, metrics, celebration hint, new-game recipe | existing contract preserved |
| Player shell and top bar | Navigation, settings, share, pause | per-game controls and own chrome | in-game chrome still present; platform top bar is Phase 2 |

## Inventory across the six games

### Controls, hints and reset

| Game | Pause/Resume today | Reset today | Hints today | Test completion today | Share UI today |
| --- | --- | --- | --- | --- | --- |
| Sudoku | in-player pause button plus visibility pause | clears input, keeps attempt | strategic drawer, 10-second cooldown | `autoSolve` in test mode | seed share in player |
| Nonograms | visibility handling; no platform pause | clears input, keeps attempt | strategic drawer, 8-second cooldown | `autoSolve` in test mode | seed share in player |
| 2048 | none yet | none | none | none yet | Play a seed still present |
| Zip | none yet | clears input, keeps attempt | next-step hint, cooldown | `autoSolve` in test mode | seed share in player |
| Minesweeper | in-player pause plus visibility/blur pause | reset still present although the target removes it | none | `autoSolve` in test mode | seed share in player |
| Sokoban | none yet | clears input, keeps attempt | none | none yet | seed share in player |

The approved target matrix (Pause and test completion for all; Reset for
Sudoku, Nonograms, Sokoban and Zip; no Reset for Minesweeper or 2048; no
user-facing Share/Play Seed for 2048) is declared in the manifests. The current
player code still contains the differences above. Phase 1 does not migrate the
players; the target declarations are the contract those phases must satisfy.

### Options and menus

| Game | Quick Play/game options today | Manifest option data |
| --- | --- | --- |
| Sudoku | variation (Classic/Mini), difficulty; hints, Auto notes, note deletion, conflict highlighting, timer | yes |
| Nonograms | variation (Classic/Color), difficulty, grid size; hints, timer | yes |
| 2048 | no board options; a New game action | yes (empty schema) |
| Zip | difficulty tier; hints, timer; pool-backed generation | yes |
| Minesweeper | difficulty; seed-pool-backed generation | yes |
| Sokoban | difficulty; local generation | yes |

Menus currently render game-owned React forms (`QuickPlay`, `NewGame`, etc.).
The manifest declares menu actions and option schemas so later phases can render
the platform menu without executable game forms. Menu order in the manifest is
Quick Play, Play a seed, Packs, Leaderboards, History, How to play, with
capability-dependent omissions.

### Guides and interactive examples

| Game | Guide sections | Demo components |
| --- | --- | --- |
| Sudoku | 4 | groups, first move, held digit |
| Nonograms | 4 | goal example |
| 2048 | 3 | goal example |
| Zip | 2 | drawing example, correction example |
| Minesweeper | 5 | try-the-board example |
| Sokoban | 3 | push, blocked push, undo |

Guide text and Dutch translations moved to game-owned locale resources.
Sections reference demo ids; the adapter exports matching components and a
repository test fails when the two drift.

### Seeds, packs and leaderboard annotations

- Seed sharing is currently separate from internal deterministic generation.
  Sudoku, Nonograms, Zip, Minesweeper and Sokoban expose a shareable generated
  seed. 2048 still exposes user-facing Play Seed in the legacy player though
  its target manifest declares no user-facing seed capability; internal
  deterministic generation stays.
- Built-in authored packs exist for Sudoku and Nonograms. Zip, Minesweeper,
  Sokoban, 2048 and the third fixture game are Quick Play-only. Pack
  presentation labels and beta-pack predicates are still executable adapter
  data.
- Leaderboard annotations are data-only `tags` callbacks. Sudoku shows hint
  counts, 2048 shows reached-goal and move annotations, Minesweeper shows
  hint/undo annotations, and Zip shows hint/undo annotations. Exact-board replay
  uses the platform-owned result/board routes and the game's parse hook.

### Test completion and test environments

Current test completion exists in Sudoku, Nonograms, Zip and Minesweeper. It is
gated by `account.testRole`, which the server exposes only in a test
environment. 2048 and Sokoban do not yet have a test-completion operation.
The target manifests declare test completion mandatory for every game. This is
a Phase 2+ implementation gap, not a waiver.

The environment authority is `TEST_ENVIRONMENT` in
[config.ts](../apps/server/src/config.ts). Test mode requires a loopback
origin/listener unless `TEST_ENVIRONMENT_ALLOW_LAN=true` is explicitly set.
Test sessions use the `aviarium-test` cookie name and a seeded test issuer;
the client asks `/api/auth/test-role` to establish or switch the test role.
Production has no test account path.

The browser reads `testEnvironment` from `/api/me`. That value is **not
persisted for offline use** today: an offline test PWA defaults the flag to
false. The approved requirement to retain server-confirmed test-environment
identity per installed origin is therefore an outstanding Phase 2 obligation.

### Deployment and data separation

Test and production are separate deployments with separate configured origins
and databases. `TEST_ENVIRONMENT` is the single environment authority; there is
no second database flag or per-result provenance system. Deployment
misconfiguration by an operator is not compensated for in application code.
The documented operator requirement is in [deployment](deployment.md).

### Offline identity, queue and beta graduation

- The service worker caches the shell and installed game assets; IndexedDB
  stores saves, pending mutations and the seed-pool cache. Offline saves are
  queued and retried when connectivity returns.
- `TEST_ENVIRONMENT` identity is not currently cached in browser storage, as
  noted above. Queued test results therefore have no retained origin marker
  to reconstruct offline.
- Beta status is per-game metadata. Leaderboard listings filter beta games
  unless test mode or the account enables them. Production daily-challenge
  selection excludes beta games.
- Zip's beta graduation used migration 035,
  `DELETE FROM leaderboard_results WHERE game_id = 'zip'`. That is the current
  game-scoped pattern; it preserves saves, completions, seed plays and published
  levels. There is no generic release-operation command yet.

### Stable compatibility mechanisms

- Sudoku: versioned rulesets, save formats, generator versions and immutable
  published level revisions; seed codes carry generator version and board
  settings; old Quick Play revisions regenerate from the seed.
- Nonograms: save formats 1 and 2 (Classic/Color), versioned marks/undo,
  frozen pre-rating Classic descriptors and generator versions.
- 2048: deterministic seed generation plus move replay and historical seed
  records; migration 034 backfills the milestone time board.
- Zip: uniqueness/proof version, measured difficulty tiers, and explicit
  leaderboard resets at migration 030 and beta graduation migration 035.
- Minesweeper: verifies saved moves and snapshots; tier-prefixed seeds reuse the
  platform seed pool.
- Sokoban: deterministic reverse-chain generator and legal solution replay;
  generated tiers use the shared seed pool only where declared.

## Runtime packaging and code-splitting observations

- Browser player entries are lazy React modules (`Player`, `Nonograms`,
  `Twenty48`, `Zip`, `Minesweeper`, `Sokoban`). They are not self-contained
  cartridges yet.
- Sudoku and Nonograms use Web Workers for puzzle preparation. The worker source
  is imported with Vite's `?worker&url`; the offline build discovers emitted
  worker files.
- Player components import shared platform UI (layout, result data contracts,
  seed screens). Game packages themselves contain no React, Fastify or `pg`
  imports.
- The executable registration and preview/guide components are still in the
  platform Vite graph. Phase 1 therefore declares the exact legacy game-owned
  browser files as game implementation in the boundary configuration. New
  platform imports outside the bridge list fail the architecture test.
- A production build still ships one shell and lazily loaded game entries. The
  self-contained package/worker/asset delivery mechanism is Phase 2 work.

## Browser, device and verification expectations

- Supported targets remain the existing ones: desktop Chromium, Firefox and
  WebKit; mobile browsers; installed PWAs on Android and iOS; and BOOX. The
  current offline verification practice uses desktop engines, real iOS/Android
  installed-PWA checks, and the BOOX device. Actual device availability must be
  recorded per run rather than assumed.
- The existing browser suite uses disposable PostgreSQL and Chromium through
  Playwright. The CI Verify workflow runs typecheck, unit tests, build and the
  browser suite. Phase 1 adds manifest generation/validation and dependency
  checks to those checks.
- Phase 2 still requires the mandatory Android/iOS installed-PWA gate against
  Aviarium's real production build and service worker. Desktop WebKit, mobile
  emulation and browser-level offline simulation do not pass that gate.

## Phase 1 contract decisions

- Manifests are JSON data. They contain no components, callbacks or imports.
- The generated registry embeds validated manifest and locale data; it has no
  game implementation.
- Capabilities are split into mandatory and optional groups. Capability
  declarations are validated against controls, runtime modes and menu actions.
- Game-owned localization resources live beside the manifest. Platform standard
  vocabulary stays in the platform messages.
- Theme palette tokens are declared in the manifest and checked against the CSS
  that currently renders them.
- Guide demos are references to exported adapter components; the reference
  graph is checked in both directions.
- Presentation facts are optional, versioned, token-valued data attached to a
  save mutation and stored separately from game save data. Level and pack
  presentation remains manifest/resource data in Phase 1.
