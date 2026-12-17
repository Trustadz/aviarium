# Cartridge migration Phase 1 report

Status: Phase 1 implementation complete and accepted by the product owner after
manual verification. The Phase 1 PR is for review; Phase 2 has not started.
The baseline was confirmed against merged `main` (Studio removal PR #104).

## Authorization and baseline

- The approved authoritative specification is preserved at
  [cartridge-architecture.md](cartridge-architecture.md); the Phase 0 evidence
  is preserved at [cartridge-phase-0-report.md](cartridge-phase-0-report.md).
- Studio removal was checked first. Pull request #104 ("Remove Studio
  authoring") was merged into `main` at commit `488cce5`; its Verify and
  Changelog checks passed before merge. Phase 1 was therefore based on current
  `main`, not on an unmerged PR branch.
- Work is on branch `agent/cartridge-phase1` in the linked worktree
  `worktrees/cartridge-phase1`. No commit was pushed, no PR was opened and
  nothing was merged or published.
- The inventory of all six games, shared surfaces, test environment, offline
  identity, beta graduation and stable-compatibility mechanisms is recorded in
  [cartridge-baseline.md](cartridge-baseline.md).

## What Phase 1 delivered

### Data-only manifests and generated registration

Each shipped game now has a data-only
`packages/<game>/cartridge.manifest.json` and game-owned English/Dutch locale
resources. The manifest declares metadata, artwork paths, theme tokens,
mandatory and optional capabilities, the fixed standard control set, menu
actions, Quick Play option fields/defaults and player presentation options,
structured guide content with demo references, localization references and
runtime package metadata. It contains no code, components or callbacks.

`scripts/generate-cartridges.ts` discovers manifests at build time, validates
them, checks every referenced asset and runtime path, checks locale keys and
guide demos, checks duplicate ids/orders and version compatibility, and emits
`packages/cartridge-sdk/src/generated.ts`. `npm run build` runs
`npm run cartridges:check` before Vite, and `npm run cartridges:generate`
refreshes the generated file. The generated file has only a type-only import
and contains no executable values; a test verifies this.

The server and browser registries now discover games from the generated
registry and join manifest ids to explicit executable adapter maps
(`apps/server/src/cartridge-adapters.ts`, `apps/web/src/cartridge-definitions.ts`,
`apps/web/src/registry.ts`). Adapter metadata is validated against the
manifest. The offline asset entry/worker list is derived from manifest runtime
metadata. The manifest order preserves the existing internal registration order; visible Library and leaderboard lists continue to sort by localized title.

### Shared presentation data moved onto the contract

- Metadata, artwork, theme class, play options and guide sections now come from
  the manifest; adapters no longer carry duplicate art, metadata or guide
  arrays.
- Guide demos are referenced by id from the manifest and resolved from adapter
  exports. A test checks both directions.
- Game-owned locale resources are merged into the platform translation catalog
  at runtime, so the shared surfaces resolve game strings without the platform
  owning them. The Dutch guide/title resources were moved out of
  `apps/web/src/messages.ts`.
- Theme palette tokens are declared for light and dark and checked against the
  CSS theme blocks that currently render them.
- Daily Challenge artwork comes from manifest artwork rather than a hard-coded
  game-id map in `Challenges.tsx`.
- Minesweeper hero artwork and the shared time formatter were moved to
  game-agnostic platform data/utility paths, removing cross-game and
  platform-to-game utility imports.

### Presentation facts

A versioned, data-only presentation contract was added in
`packages/game-sdk/src/presentation.ts`. It accepts at most 16 unique
namespaced facts with token/number/boolean values, rejects markup/prose, and is
separate from game save data. A save mutation may carry an optional top-level
`presentation` value; the server stores it in `saves.presentation`, copies it
to `completions.presentation`, and returns it from `/api/progress` without
changing game validation. Migration `038-cartridge-presentation-facts.sql` adds
the columns; historical rows remain null and use platform fallbacks.

### Automated architectural enforcement

`packages/cartridge-sdk/src/boundary.ts` builds a TypeScript-aware production
import graph including static imports, re-exports, dynamic imports and CSS
imports. It rejects:

- game-to-game imports, including indirect routes through helpers;
- game-to-platform imports and game framework imports (React, Fastify, pg);
- shared-package-to-game imports;
- platform-to-game imports outside the declared adapter list;
- game CSS imported into platform code;
- unresolved local imports.

`packages/cartridge-sdk/src/architecture-config.ts` is the explicit, shrinking
legacy list of game-owned browser files and permitted registration bridges.
`packages/cartridge-sdk/src/repository.test.ts` runs the checker over the real
repository, validates theme/demo consistency, verifies the generated registry
is current and data-only, and rejects new game-id branches in generic platform
modules (the three existing marketing/compact-share/cache exceptions are named).

### Deliberate-violation evidence

The enforcement tests do not only show that compliant code passes:

- `boundary.test.ts` builds temporary repositories with game-to-game (direct,
  dynamic and indirect) imports, re-exports, undeclared platform imports,
  shared-package routes, game CSS leakage, game-to-platform imports, framework
  imports and unresolved imports; each scenario must produce the expected
  violation.
- `manifest.test.ts` mutates real manifests to remove mandatory capabilities,
  contradict controls/modes/menu actions, add unknown capabilities, duplicate
  options/workers/resources/ids/orders, add invalid defaults, remove locale
  keys, use unsafe theme values and use unsupported manifest/runtime/package
  versions; each must fail.
- `generator.test.ts` runs build-time discovery against temporary packages with
  a missing artwork asset and an unused guide demo; both must fail.
- `presentation.test.ts` proves invalid presentation payloads are rejected and
  that presentation facts stay outside game-owned save data.

## Verification results

See the final verification run recorded for this report. Commands run in the
Phase 1 worktree:

- `npm run cartridges:check`
- `npm run typecheck`
- `npm test`
- `npm run build`
- `npm run test:browser` (disposable PostgreSQL and Chromium)

The exact outcomes are recorded in the handoff response and repeated in
[cartridge-phase-1-verification.md](cartridge-phase-1-verification.md).

## Known limitations and deferred work

These are deliberate Phase 1 boundaries, not claims of completion. Every
deferred architectural requirement and the migration phase responsible for it
is recorded in [cartridge-deferred-work.md](cartridge-deferred-work.md).

1. **Players are not migrated.** Player components, previews, seed review,
   menu forms, pack presentation and guide demo components remain executable
   adapters in `apps/web`. The runtime host, protocol, platform top bar, pause,
   reset confirmation, Auto Solve, share sheet and result-sheet integration are
   Phase 2+ work.
2. **Capability declarations are the target baseline.** Sudoku, Nonograms, Zip
   and Minesweeper have `autoSolve` today; 2048 and Sokoban do not yet. Pause is
   not yet platform-owned for every game. Minesweeper still shows a legacy
   Reset control and 2048 still shows legacy user-facing Play Seed despite the
   target manifests declaring those capabilities absent. The target declarations
   are authoritative for later phases and the inventory records the differences.
3. **Self-contained packages are not built.** Manifests declare source entry,
   worker, style and resource paths. Phase 2 must build self-contained modules
   and workers, integrate the real service worker, verify cached resource
   delivery and run the production offline flow.
4. **Presentation facts are not yet persisted on level and pack records.**
   Attempt and completion facts are persisted; level/pack presentation is
   manifest/resource data for Phase 1. A later level/pack storage design needs
   explicit design and approval.
5. **Test-environment identity is not retained offline.** The browser learns
   `testEnvironment` from `/api/me` while online and does not currently cache
   it per origin. This remains the known Phase 2 offline test-queue obligation.
6. **No generic beta-graduation release operation exists yet.** The current
   pattern is the game-scoped Zip leaderboard deletion migration (035); the
   beta-era synchronization and older-cartridge protection remain later work.
7. **Design-system package boundary is not implemented.** The shared design
   system is still platform CSS/components in this phase. Import boundaries are
   enforced for existing game packages and the legacy adapter list; the shared
   design-system extraction is later work.
8. **LAN HTTP preview cannot exercise offline installation.** Service workers and game downloads require a secure context (HTTPS or localhost/loopback). The LAN preview at an HTTP IP is not a secure context, so Firefox/Chrome expose no service worker there and no game can be installed. This is not a Phase 1 regression; the browser suite verifies offline behavior on loopback. Real devices still require HTTPS and the Phase 2 gate.
9. **Real-device gate not attempted.** Phase 2's mandatory Android/iOS
   installed-PWA acceptance and BOOX checks remain unverified. Desktop browser
   or emulation cannot substitute.
10. **Legacy exceptions remain explicit.** The architecture configuration names
   every game-owned browser file still under `apps/web`; the repository test
   prevents new ones. Removing these exceptions is part of the game migration
   phases and final cleanup.

## Product-owner acceptance checklist

- [ ] Confirm the approved target capability matrix in the six manifests.
- [ ] Confirm that the data-only manifest/registry shape is acceptable as the
      basis for Phase 2.
- [ ] Confirm the provisional contract and the explicit legacy adapter
      boundary are acceptable, including the Phase 1 presentation-fact design.
- [ ] Review the deliberate-violation test evidence and the boundary report.
- [ ] Review the known limitations and confirm the Phase 2 obligations listed
      above.
- [ ] Approve the local changes before they are committed/pushed or a PR is
      opened, if desired.
- [ ] Give explicit approval before starting Phase 2.

No Phase 2 work, runtime host, top bar or game migration was begun.
