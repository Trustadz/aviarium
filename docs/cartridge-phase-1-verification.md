# Cartridge migration Phase 1 verification

Date: 2026-12-17. Environment: Linux, Node 24.22.3, npm 11.19.1, Google Chrome
159.0.8154.107. Browser checks used a disposable PostgreSQL 15 (bookworm)
container. No production deployment, push, merge or publication was performed.

## Baseline precondition

- Studio removal: pull request #104, merged into `main` at `488cce5`
  (2026-12-17T14:53:58Z). Its **Verify** and **Changelog** checks both passed
  before merge. Phase 1 was based on that merged `main`, not on an unmerged PR
  branch.
- The Phase 1 worktree/branch is `worktrees/cartridge-phase1`,
  `agent/cartridge-phase1`.

## Commands and results

| Command | Result |
| --- | --- |
| `npm run cartridges:check` | passed: registry current for sudoku, nonograms, 2048, zip, minesweeper, sokoban |
| `npm run architecture:check` | passed: 228 files and 1131 imports, no violations |
| `npm run typecheck` | passed (exit 0) |
| `npm test` | passed: 319 tests, 0 failures |
| `npm run build` | passed; generated-registry check, Vite build and server TypeScript build completed |
| `npm run changelog:check` | passed: 31 fragments valid |
| `npm run test:browser` | passed under disposable PostgreSQL and Chrome |

The normal `npm run test:browser` command was run with port overrides because
port 4183 was already occupied in this environment:

```sh
AVIARIUM_BROWSER_TEST_DATABASE_URL=postgresql://postgres:aviarium-ci@127.0.0.1:5432/postgres \
AVIARIUM_CHROMIUM=/usr/bin/google-chrome \
AVIARIUM_BROWSER_TEST_PORT=4184 \
AVIARIUM_CHALLENGE_TEST_PORT=4188 \
npm run test:browser
```

The first PR CI run exposed a CI-only false positive: the boundary checker
reported the seed tool's imports of generated `dist/` output as unresolved
before the build had run. Imports resolving under `dist/` are now treated as
generated build output, with a regression test in `boundary.test.ts`; the
source boundary itself is unchanged. The final local and CI checks pass.

The browser suite completed successfully, including:

- OIDC fixture sign-in, PKCE, account switching and logout;
- localization, beta/test-environment and offline/local flows;
- the signed-in API, save, conflict, progress and offline sync checks;
- Library, game menus, guides, packs, Continue/History, leaderboards,
  Challenges, localization, reader/reduced-motion and keyboard/touch checks;
- the result-sheet and daily-challenge flows;
- `tests/platform-fixture-smoke.mjs`, which now also persists presentation
  facts through `POST /api/progress` and verifies them on both the save and
  completion returned by `GET /api/progress`;
- Sokoban phone controls, seed replay, result and guide checks.

The browser suite is browser-level verification, not the mandatory Phase 2
installed-PWA real-device gate. Android, iOS and BOOX installed-PWA testing
was not performed in this environment.

## Mandatory CI and legacy-exception freeze

The Verify workflow now runs `npm run cartridges:check && npm run architecture:check`
as an explicit step before `npm run typecheck && npm test && npm run build`.
`npm run build` also runs the generated-registry check. The repository test
asserts that the workflow contains both commands and that the build script
keeps the manifest check, so the checks cannot quietly become manual-only.

The legacy game UI files, allowed registration importers and platform game-id
branch exceptions are frozen in the repository test as well. Expanding any list
requires an intentional test update in addition to the configuration change;
shrinking is the expected migration work. The phase-by-phase deferred work
record is [cartridge-deferred-work.md](cartridge-deferred-work.md).

## Specification preservation

The preserved [migration specification](cartridge-architecture.md) was compared
with the supplied original after removing the repository provenance note: the
remaining bytes are identical. [The Phase 0 report](cartridge-phase-0-report.md)
is byte-identical to the supplied evidence. No deferred requirement was removed
from the authoritative specification.

## Deliberate violation evidence

The following tests fail intentionally constructed violations rather than only
checking the current tree:

- `packages/cartridge-sdk/src/boundary.test.ts`: game-to-game direct,
  re-export, dynamic and indirect imports; platform-to-game and shared-package
  routes; game CSS leakage; game-to-platform imports; forbidden framework
  imports; unresolved local imports. Each scenario asserts the expected rule.
- `packages/cartridge-sdk/src/manifest.test.ts`: missing mandatory capability;
  unknown capability; control/mode/menu contradiction; duplicate id/order;
  duplicate option/worker/resource; invalid option default; missing locale key;
  unsafe theme value; unsupported manifest/runtime/package version.
- `packages/cartridge-sdk/src/generator.test.ts`: missing artwork asset and
  unused guide demo in temporary packages.
- `packages/cartridge-sdk/src/presentation.test.ts`: markup/prose values,
  duplicate facts, unknown version, too many facts, and separation from
  game-owned save data.
- `packages/cartridge-sdk/src/repository.test.ts`: actual repository boundary
  report, stale generated registry, non-data-only generated output, theme/CSS
  drift, demo/adapter drift, platform game-id branches and localization
  ownership.

## Verification limitations

- The LAN HTTP preview is not a secure context. Browsers do not expose service
  workers there, so game downloads and offline launch cannot be verified through
  the LAN IP. Offline verification uses loopback/HTTPS; the browser suite's
  offline checks ran on loopback.
- Real iOS/Android installed-PWA offline testing and BOOX hardware testing
  remain outstanding for Phase 2; they are not claimed here.
- The browser suite runs desktop Playwright Chrome against disposable
  PostgreSQL. It does not prove installed-PWA cache behavior.
- No separate performance, memory or package-size measurements were taken in
  Phase 1; those belong to the Phase 2 acceptance gate.
- The current player implementations still contain the capability differences
  recorded in [cartridge-baseline.md](cartridge-baseline.md); manifests declare
  the target contract that later game phases must implement.
