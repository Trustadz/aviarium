# Cartridge data contract (provisional)

Status: **provisional**. Phase 1 establishes the data-only foundation and
Phase 2 establishes the isolated runtime host, self-contained package format,
service-worker package lifecycle, platform palette consumption and level/pack
presentation facts. The approved final architecture is
[the migration specification](cartridge-architecture.md); deferred obligations
and their responsible phases are recorded in
[cartridge-deferred-work.md](cartridge-deferred-work.md). The existing
executable [game contract](game-contract.md) remains the bridge for the games
and non-gameplay surfaces that have not migrated yet. Extensions to this
contract require explicit product-owner approval after the baseline is accepted.
Phase 2's implementation evidence is in
[the Phase 2 report](cartridge-phase-2-report.md).

## What a cartridge manifest is

A manifest is data, not code. It lives at
`packages/<game>/cartridge.manifest.json` and describes what Aviarium needs to
discover, present, validate and package one game. It contains no components,
callbacks, imports, game logic or executable presentation. Game code remains in
the executable adapters until its migration phase; the Phase 2 proof game's
gameplay runs in its runtime package while its remaining legacy surfaces are
still adapters.

The manifest schema and validation live in
`packages/cartridge-sdk/src/manifest.ts` and `validation.ts`. The generated
registration is `packages/cartridge-sdk/src/generated.ts`; it is built from the
manifests and their locale resources by `scripts/generate-cartridges.ts`.

The generated registry currently supplies:

- stable game id and platform list order (`order`);
- game-owned title and description;
- beta status and input modes;
- artwork references;
- theme class and validated light/dark palette tokens for platform surfaces;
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
runtime/player behavior match these declarations. Phase 1 did not change the
players; Phase 2 implements the proof game's runtime gameplay shell, and the
other games and remaining surfaces follow in later phases.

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
Mode-specific operation restrictions are enforced by the runtime protocol:
only gameplay may create or change saved attempts, results, milestones or new
games; review, seed-review and guide-demo are inert for state changes. The
platform also restricts mode-specific commands and runtime control requests.
The platform surface for a mode is still being migrated game by game.

## Theme tokens

Each manifest declares its theme class and light and dark palette tokens for
the platform-owned surfaces. Required tokens are `surface`, `text`, `muted`,
`accent`, `accentStrong`, `buttonText`, `tint` and `border`; `errorBackground`,
`errorText` and `feedback` are optional and inherit the platform palette when
omitted.

Token values are concrete CSS colour expressions, not arbitrary CSS. The
validator rejects markup, braces, semicolons, URLs and `expression()`.
Platform-owned surfaces consume the manifest palette directly and cannot resolve
custom properties that exist only inside game CSS. The repository test resolves
the game CSS theme variables for comparison and asserts that shipped platform
palette tokens contain no `var(...)` references. Sokoban's palette was resolved
to concrete light/dark values in Phase 2; Sudoku's platform-variable references
were also resolved so the shipped palette is concrete. Internal game CSS may
still use its own custom properties and reader fallbacks; that CSS is bundled
into the runtime package, not into the platform document.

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
framework. The runtime protocol includes a guide-demo mode, but the proof
game's guide demos remain on the legacy guide surface until Phase 3; the
focused fixture tests cover the protocol restrictions.

## Runtime package metadata

Each manifest declares:

- `runtime.contractVersion` and `supportedContractVersions`;
- `runtime.packageFormatVersion` and `packageVersion`;
- `runtime.modes`;
- `runtime.entry`, `runtime.workers`, `runtime.styles`;
- `runtime.resources`: declared resources the runtime may resolve.

Paths are repository source paths. `scripts/build-cartridges.ts` builds every
manifest whose runtime entry lives under `packages/<game>/runtime/` into a
generation directory with a self-contained main module, declared workers,
bundled styles and declared resources. The runtime may bundle a game UI
framework such as React and game-agnostic shared packages; its game logic stays
in the framework-free `packages/<game>/src` package. The build emits SHA-256 integrity values,
byte sizes and package/contract versions. A runtime may receive only resources
and worker source declared by its current verified package; there is no general
resource fetch proxy. Assets the runtime may need are declared rather than
fetched from same-origin URLs. The proof game is packaged this way; the other
games remain on legacy source entries until their phases.

## Isolated runtime host and package verification

The platform creates an opaque-origin iframe with `sandbox="allow-scripts"` and
a platform-generated `srcdoc`. The document contains only the verified package's
inline module, bundled style and platform-constructed CSP; the script nonce comes
from the serving HTML response. The child CSP disallows connections, frames,
objects, base changes, forms and same-origin script/worker/asset URLs while
allowing the nonce, inline styles, `data:` images and Blob workers. The platform
CSP allows the same nonce and Blob workers so the child policy can intersect with
it without relaxing the platform's script policy.

The protocol is versioned in `packages/cartridge-runtime`. Messages are delivered
over a private `MessageChannel`, not the window message channel. Each runtime is
bound to one instance id and attempt id; sequence numbers reject duplicate,
stale and out-of-order messages. The host rejects state changes outside gameplay
and control requests that the mode does not allow. The runtime never obtains the
platform document, platform storage, Cache Storage, IndexedDB or the service
worker API; the platform's service worker is not required to control the opaque
runtime. Script self-navigation remains a documented browser limitation: a
sandboxed runtime can navigate itself to a platform endpoint, but the request
does not carry the session cookie and cannot read platform content. The platform
continues to rely on server authentication, authorization, SameSite cookies,
origin checks and CSRF protections.

The platform stores each package generation in a versioned Cache Storage cache.
The service worker fetches all files before writing a generation, so an
interrupted update leaves the previous generation intact. The host verifies
every file's integrity and the package's host compatibility before activation
and may use a previously downloaded compatible generation when the current one
is missing or corrupt. Incompatible or unsafe packages are never activated.

## Level and pack presentation facts

Level and pack records use the same versioned presentation-fact contract as saves
and completions, stored separately in `published_levels.presentation` and
`pack_revisions.presentation` by migration
`039-cartridge-level-pack-presentation.sql`. A game supplies facts through the
optional `GameDefinition.presentation` hooks (`level` and `pack`); the generic
pipeline validates them and stores them for generated levels, Quick Play,
challenge levels, built-in packs and published pack revisions. APIs return them
with catalog, level, progress, leaderboard, pack and challenge records.
Historical records without facts remain null and use existing platform fallbacks.

Shared surfaces render declared facts with manifest labels, game locale
resources and platform formatting. Undeclared keys and missing labels are
omitted rather than rendered raw. The proof game supplies level width/height
facts and checkpoint attempt facts; its History surface renders the declared
level facts. Pack catalog/chapter surfaces have the generic rendering path for
game phases that supply pack facts. Game phases own the fact keys they declare
in their manifests.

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

## Registration and adapters

Server and browser registries are built by joining the generated manifest
registry to explicit executable adapter maps:

- `apps/server/src/cartridge-adapters.ts` + `game-registry.ts`;
- `apps/web/src/cartridge-definitions.ts` + `game-definitions.ts`;
- `apps/web/src/registry.ts` for the browser presentation adapters.
- `apps/web/src/cartridge-host.ts` and `CartridgePlayer.tsx` for the isolated
  runtime host and platform gameplay shell, driven by the manifest runtime data.

Adapter metadata is validated against the manifest (id, title, description,
e-reader flag, input modes, beta status and game contract version). Generated
registration order is the manifest registration order; visible Library and leaderboard lists continue to sort by localized title as before.
Legacy offline build entries and workers are derived from runtime metadata in
`apps/web/game-assets.ts`; packaged cartridge entries are built by
`scripts/build-cartridges.ts` and cached by the production service worker. The
shared `packages/cartridge-runtime` protocol/package helpers and
`packages/cartridge-design-system` controls are game-agnostic packages. The
game runtime entry lives inside its game package and imports only shared
packages and its own game code; it is game UI, not a platform bridge.

Adding a game does not require a platform game-id branch. The target cartridge
form requires a manifest, locale resources, a shared game definition, a
self-contained runtime entry under `packages/<game>/runtime/`, and the
corresponding registration entries. A game whose non-gameplay surfaces have not
migrated still needs its transitional legacy web adapter. The boundary test
rejects a platform module that imports a game package or game UI outside the
declared adapters.

## Automated enforcement

The migration adds these checks:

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
  package-to-game, platform-to-game, game-package-to-UI,
  game-runtime-to-legacy-UI and game-CSS-in-platform edges; checks indirect
  game/shared routes; and fails on unresolved local imports.
  `packages/cartridge-sdk/src/architecture-config.ts` is the explicit, shrinking
  legacy list of game-owned browser files and allowed registration bridges.
  `npm run architecture:check` prints the same report as a standalone command.
- **Deliberate violation tests:** `boundary.test.ts` constructs temporary
  repositories with each forbidden edge and proves the checker reports it.
  `manifest.test.ts` and `generator.test.ts` prove invalid manifests, missing
  assets, duplicates, missing locale resources, unsupported versions and
  unsafe theme values fail. A repository test also proves platform modules do
  not branch on a game id outside the explicit legacy exceptions.
- **Theme drift:** the repository test resolves CSS theme variables, compares
  manifest palette tokens with the CSS that renders them and rejects unresolved
  `var(...)` platform palette tokens.
- **Demo consistency:** the repository test compares manifest demo references
  with the adapters' exported demo maps.
- **Data-only registration:** the repository test verifies the generated file
  has only a type-only import, no functions, no callbacks and no executable
  values.
- **Runtime protocol and packages:** protocol tests cover identity, sequence,
  mode and command restrictions, invalid messages and package compatibility;
  host tests cover integrity verification, current-package preference, fallback
  and rejection of incompatible or missing packages; the build refuses unsafe
  inline script content and non-self-contained entries. The boundary checker
  separately classifies runtime UI, allowing framework libraries but rejecting
  platform/legacy-UI imports and game-logic-to-UI imports.
- **Browser runtime and isolation:** `tests/cartridge-runtime-smoke.mjs` uses
  the production build, actual service worker and persistent browser profile for
  the shell, controls, worker, offline restore, queued sync, theme/localization,
  reader/reduced motion and production non-exposure.
  `tests/cartridge-isolation.mjs` uses a deliberately misbehaving runtime for
  sandbox, CSP, storage, network, worker, asset, popup, navigation and
  cross-runtime probes.

The Phase 2 browser checks are desktop Chromium against the production build.
The mandatory Android/iOS installed-PWA real-device gate is still required
before Phase 2 approval and Phase 3; it is not claimed by these checks.
