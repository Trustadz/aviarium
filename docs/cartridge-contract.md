# Cartridge data contract (provisional)

Status: **provisional**. Phase 1 establishes the data-only foundation. The
approved final architecture is [the migration specification](cartridge-architecture.md);
deferred obligations and their responsible phases are recorded in
[cartridge-deferred-work.md](cartridge-deferred-work.md). The existing
executable [game contract](game-contract.md) remains the bridge
while players move to the isolated runtime. Extensions to this contract require
explicit product-owner approval after the baseline is accepted.

## What a cartridge manifest is

A manifest is data, not code. It lives at
`packages/<game>/cartridge.manifest.json` and describes what Aviarium needs to
discover, present, validate and package one game. It contains no components,
callbacks, imports, game logic or executable presentation. Game code remains in
the executable adapters until its migration phase.

The manifest schema and validation live in
`packages/cartridge-sdk/src/manifest.ts` and `validation.ts`. The generated
registration is `packages/cartridge-sdk/src/generated.ts`; it is built from the
manifests and their locale resources by `scripts/generate-cartridges.ts`.

The generated registry currently supplies:

- stable game id and platform list order (`order`);
- game-owned title and description;
- beta status and input modes;
- artwork references;
- theme class and validated light/dark palette tokens;
- mandatory and optional capability declarations;
- the fixed standard control declaration;
- declarative menu actions;
- Quick Play option fields, defaults and player presentation options;
- structured guide content with demo references;
- game-owned localization resource references;
- runtime modes, package/contract versions, entry, workers, styles and declared
  resources.

Fields not needed by a current game are omitted. There is no runtime
self-registration, remote service discovery, marketplace or arbitrary endpoint
description. The platform may read, verify and supply declared package bytes;
it must not evaluate game logic.

## Capabilities

Every manifest declares a `capabilities.mandatory` object. Its current fields
are all literal `true`: `pauseResume`, `testCompletion`, `saveRestore`,
`completionReporting`, `theme` and `sharedControls`.

`capabilities.optional` declares the optional product capabilities:

| Capability | Values | Meaning |
| --- | --- | --- |
| `reset` | boolean | Reset this game's mechanics justify |
| `seedSharing` | boolean | user-facing Share |
| `playSeed` | boolean | user-facing Play Seed and seed-review mode |
| `hints` | `none`, `strategic`, `next-step` | hint mechanic |
| `milestones` | boolean | non-completion celebration |
| `packs` | boolean | authored/built-in packs |
| `guide` | boolean | structured How to play content |
| `readerMode` | boolean | e-reader/reader presentation |
| `leaderboards` | boolean | result boards and annotations |
| `dailyChallenges` | boolean | eligible for platform daily challenges |

Validation keeps declarations consistent. For example, the standard Reset
control must match the Reset capability, Share must match seed sharing,
`seed-review` mode must match Play Seed, guide-demo mode must match guide
examples, and every declared menu action must be supported by the matching
capability. `dailyChallenges` requires `leaderboards`.

The approved target matrix is encoded in the shipped manifests and tested:
Sudoku, Nonograms, Sokoban and Zip support Reset; Minesweeper and 2048 do not.
2048 declares no Share or Play Seed. Hints are strategic for Sudoku and
Nonograms, next-step for Zip, and absent elsewhere. All six declare test
completion and reader-mode support. Player migration phases must make the
legacy player behavior match these declarations; Phase 1 does not change the
players.

## Standard controls and runtime modes

The fixed standard control declaration is `back`, `autoSolve`, `reset`, `share`
and `pauseResume`. Back, Auto Solve and Pause/Resume are literal `true` because
the product owns them; Reset and Share follow their capability declarations.
Test completion is test-environment only and is a platform-authorized command,
not a player-facing game control.

Runtime modes currently are:

- `gameplay` (required);
- `review` (required);
- `seed-review` (only with Play Seed);
- `guide-demo` (only when guide sections reference demos).

There is no mode for test completion, demo saves or public arbitrary features.
Mode-specific operation restrictions are enforced by the runtime protocol in
Phase 2; Phase 1 declares which modes the package supports.

## Theme tokens

Each manifest declares its theme class and light and dark palette tokens for
the platform-owned surfaces. Required tokens are `surface`, `text`, `muted`,
`accent`, `accentStrong`, `buttonText`, `tint` and `border`; `errorBackground`,
`errorText` and `feedback` are optional and inherit the platform palette when
omitted.

Token values are CSS colour expressions, not arbitrary CSS. The validator
rejects markup, braces, semicolons, URLs and `expression()`. A repository test
compares every declared token with the CSS theme block that currently renders
it, so palette data cannot silently drift before the top bar and other
platform surfaces consume it directly. Game-specific presentation tokens
remain in game CSS until they are needed by platform-owned surfaces.

## Artwork, localization and guides

Artwork is referenced by repository path. The browser resolves those paths
through one Vite asset map; game adapters no longer import their platform
artwork. Every referenced file must exist at build-time discovery.

Game-owned localization resources are JSON files next to the manifest. The
manifest names the default locale and every locale file. A localized text
reference has `{ source: 'game' | 'platform', key }`. Game-source keys must
exist in every declared locale; platform-source keys refer to platform
vocabulary and are not duplicated into game packages. The language fallback
chain is selected locale, then the declared default locale, then the platform
message. Build-time validation rejects raw keys in shipped game content. Shared
components use platform labels; truly game-specific labels stay game-owned.

Guide content is structured data: sections with localized titles, paragraphs
and optional demo ids. The manifest also declares the demo ids the game
provides; every demo reference must be declared and every declared demo must be
referenced. The browser adapter exports the matching components and a test
compares the two sets. Guide demos are not a general tutorial programming
framework; their execution moves into the isolated demo runtime in Phase 2.

## Runtime package metadata

Each manifest declares:

- `runtime.contractVersion` and `supportedContractVersions`;
- `runtime.packageFormatVersion` and `packageVersion`;
- `runtime.modes`;
- `runtime.entry`, `runtime.workers`, `runtime.styles`;
- `runtime.resources`: declared resources the runtime may resolve.

Paths are repository source paths until the Phase 2 packager emits
self-contained artifacts. They are still sufficient for discovery, validation,
the offline asset list and declared-resource delivery planning. A runtime may
receive only resources declared by its current verified package; there is no
general resource fetch proxy. Assets the runtime may need are declared rather
than fetched from same-origin URLs. Phase 2 replaces the source entry with a
self-contained main module and worker and verifies resource delivery.

## Presentation facts

`packages/game-sdk/src/presentation.ts` defines the small, versioned
data-only presentation contract. A facts payload is:

```json
{
  "version": 1,
  "facts": [
    { "key": "score", "value": 2048 },
    { "key": "difficulty", "value": "hard" },
    { "key": "zip.hintsUsed", "value": 3, "format": "number" }
  ]
}
```

Facts are limited to 16 entries, unique namespaced keys and token, number or
boolean values. String values must be language-independent tokens; markup,
free prose and executable UI are rejected. Facts are not authoritative
gameplay state, cannot decide leaderboard eligibility and do not replace server
validation. The platform renders labels from game resources and falls back to
platform presentation for historical data without facts.

`mutationHeader` accepts an optional top-level `presentation` value, separate
from game-owned save data. The server validates it, stores it in the
`saves.presentation` column and copies it to `completions.presentation` when a
completion is recorded. `GET /api/progress` returns it with saves and
completions. A later checkpoint without facts does not erase earlier facts.
The migration is `038-cartridge-presentation-facts.sql`. Existing rows remain
null and continue to use platform fallbacks.

Persisting facts on individual level and pack records is not yet implemented;
those surfaces use manifest metadata/resources in Phase 1. That extension needs
the same contract and an explicit level/pack storage design in a later phase.

## Registration and adapters

Server and browser registries are built by joining the generated manifest
registry to explicit executable adapter maps:

- `apps/server/src/cartridge-adapters.ts` + `game-registry.ts`;
- `apps/web/src/cartridge-definitions.ts` + `game-definitions.ts`;
- `apps/web/src/registry.ts` for the browser presentation adapters.

Adapter metadata is validated against the manifest (id, title, description,
e-reader flag, input modes, beta status and game contract version). Generated
registration order is the manifest registration order; visible Library and leaderboard lists continue to sort by localized title as before.
Offline build entries and workers are derived from runtime metadata in
`apps/web/game-assets.ts`.

Adding a game does not require a platform game-id branch. It requires a
manifest, locale resources, a shared game definition, a web adapter and the
corresponding registration entries. The boundary test rejects a platform module
that imports a game package or game UI outside the declared adapters.

## Automated enforcement

Phase 1 adds these checks:

- **Generation and validation:** `npm run cartridges:check` runs
  `scripts/generate-cartridges.ts`; the build, unit tests and repository test
  fail if the generated registry is stale, a manifest is invalid, a referenced
  asset is missing, a capability contradicts a control/mode/menu declaration,
  a locale key is missing, a source key is raw, or a version is incompatible.
- **Registry validation:** duplicate ids/orders, duplicate options/resources,
  invalid defaults, unknown/duplicate guide demos and unsupported capability
  fields fail closed.
- **Dependency enforcement:** the TypeScript-aware import graph in
  `packages/cartridge-sdk/src/boundary.ts` includes imports, re-exports and
  dynamic imports. It rejects game-to-game, game-to-platform, shared
  package-to-game, platform-to-game and game-CSS-in-platform edges; checks
  indirect game/shared routes; and fails on unresolved local imports.
  `packages/cartridge-sdk/src/architecture-config.ts` is the explicit, shrinking
  legacy list of game-owned browser files and allowed registration bridges.
  `npm run architecture:check` prints the same report as a standalone command.
- **Deliberate violation tests:** `boundary.test.ts` constructs temporary
  repositories with each forbidden edge and proves the checker reports it.
  `manifest.test.ts` and `generator.test.ts` prove invalid manifests, missing
  assets, duplicates, missing locale resources, unsupported versions and
  unsafe theme values fail. A repository test also proves platform modules do
  not branch on a game id outside the explicit legacy exceptions.
- **Theme drift:** the repository test compares manifest palette tokens with
  the CSS that renders them.
- **Demo consistency:** the repository test compares manifest demo references
  with the adapters' exported demo maps.
- **Data-only registration:** the repository test verifies the generated file
  has only a type-only import, no functions, no callbacks and no executable
  values.

Browser isolation, pause suspension, network restrictions and visual
consistency are not claimed by these Phase 1 checks; they belong to Phase 2 and
later targeted tests.
