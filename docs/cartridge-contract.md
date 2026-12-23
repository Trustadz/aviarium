# Cartridge data contract (provisional)

Status: **provisional**. Phase 1 establishes the data-only foundation and
Phase 2 establishes the isolated runtime host, self-contained package format,
service-worker package lifecycle, platform palette consumption and level/pack
presentation facts. Phase 3 establishes the prepared-level handoff, completes
the first full game migration and removes that game's legacy browser surface.
Phase 4 completes the second game migration (Sudoku) and removes its legacy
browser surface without changing this contract. The approved final architecture is
[the migration specification](cartridge-architecture.md); deferred obligations
and their responsible phases are recorded in
[cartridge-deferred-work.md](cartridge-deferred-work.md). The existing
executable [game contract](game-contract.md) remains the bridge for the games
and non-gameplay surfaces that have not migrated yet. Phase 2's implementation
evidence is in [the Phase 2 report](cartridge-phase-2-report.md). Phase 2 was
approved by the product owner on 2026-12-18 and merged into `main`. Phase 3 was
approved and merged into `main`. Phase 4 was approved by the product owner on
2026-12-23 after confirming historical-save and shared-seed-code compatibility;
see [the Phase 4 report](cartridge-phase-4-report.md). Contract changes follow
the governance rules below.

## Contract governance

The approved architecture remains authoritative. The platform–game contract
includes this data contract, the runtime protocol, the presentation contract
and the executable game contract. Contract changes are exceptional, not a
routine part of developing or migrating games.

- Every addition, removal or semantic change to the platform–game contract
  requires explicit product-owner approval before implementation, including
  optional and backwards-compatible extensions.
- Approval of a game migration, a new game, a phase or a PR does not implicitly
  authorize a contract change.
- Present each proposed contract change separately and explain:
  1. the requirement that cannot be met;
  2. why the existing contract is insufficient;
  3. the proposed change;
  4. its impact on existing games and backwards compatibility;
  5. whether a simpler alternative exists.
- Do not circumvent the contract through game-specific exceptions or
  undocumented behaviour.
- Implementation changes that preserve the existing contract do not require
  separate contract approval.

## What a cartridge manifest is

A manifest is data, not code. It lives at
`packages/<game>/cartridge.manifest.json` and describes what Aviarium needs to
discover, present, validate and package one game. It contains no components,
callbacks, imports, game logic or executable presentation. Game code remains in
the executable adapters until its migration phase; from Phase 3 Sokoban has no
browser game implementation, and its gameplay, preparation, guide demos and
leaderboard facts run from its runtime package and manifest.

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
- Quick Play option fields, defaults and player presentation options (the
  approved `options.playOptions` field is the player-settings declaration);
- optional per-choice `requires` declarations for dependent Quick Play
  generation-option availability (see below);
- structured guide content with demo references;
- game-owned localization resource references;
- runtime modes, package/contract versions, entry, workers, styles and declared
  resources.

Fields not needed by a current game are omitted. There is no runtime
self-registration, remote service discovery, marketplace or arbitrary endpoint
description. The platform may read, verify and supply declared package bytes;
it must not evaluate game logic.

### Dependent Quick Play generation options

An `options.quickPlay.fields[].choices[]` entry may carry an optional
`requires` object: a map from another Quick Play field key to the allowed
values for that field. For example, Sudoku's Hard, Extreme and Genius choices
declare `"requires": { "size": [9] }`; Classic (9) permits them and Mini (6)
does not.

The declaration is data only. It contains no expressions, callbacks, custom
conditions or general-purpose rules engine. Its semantics are:

- a choice is offerable only when every referenced field currently has one of
  the listed values;
- referenced fields must be other fields in the same manifest, and listed
  values must be choices of those fields;
- dependencies must be acyclic and every choice and the declared defaults must
  have at least one satisfiable assignment;
- a choice without `requires` is always available, so existing manifests and
  older installed cartridges are unaffected;
- the platform filters the choices it presents and resolves a previously
  selected value that has become unavailable to the nearest valid lower choice
  in the field's declared order, otherwise to the field's valid default (then
  the first valid choice). It persists the resolved choice with the existing
  per-field Quick Play storage;
- the game remains authoritative. Runtime generation and server-side/save
  validation continue to reject invalid generation combinations; the
  dependency declaration only controls what the platform offers.

`validateCartridgeManifest` rejects self-references, unknown fields, invalid
values, circular dependencies, unsatisfiable choices and unsatisfiable
defaults. The manifest schema version remains 1; the field is optional, and a
platform that does not understand the extension rejects a manifest containing
it rather than silently offering invalid combinations. The approved decision
record is [the Quick Play dependency record](cartridge-contract-proposal-quick-play-dependencies.md).

## Capabilities

Every manifest declares a `capabilities.mandatory` object. Its current fields
are all literal `true`: `pauseResume`, `testCompletion`, `saveRestore`,
`completionReporting`, `theme` and `sharedControls`.

`capabilities.optional` declares the optional product capabilities:

| Capability | Values | Meaning |
| --- | --- | --- |
| `reset` | boolean | Reset this game's mechanics justify |
| `seedSharing` | boolean | user-facing Share |
| `playSeed` | boolean | user-facing Play Seed; requires the seed-review mode |
| `hints` | `none`, `strategic`, `next-step` | hint mechanic |
| `milestones` | boolean | non-completion celebration |
| `packs` | boolean | authored/built-in packs |
| `guide` | boolean | structured How to play content |
| `readerMode` | boolean | e-reader/reader presentation |
| `leaderboards` | boolean | result boards and annotations |
| `dailyChallenges` | boolean | eligible for platform daily challenges |

Validation keeps declarations consistent. For example, the standard Reset
control must match the Reset capability, Share must match seed sharing,
Play Seed requires the `seed-review` mode, guide-demo mode must match guide
examples, and every declared menu action must be supported by the matching
capability. `seed-review` is internal level preparation and may be declared
without Play Seed or Share. `dailyChallenges` requires `leaderboards`.

The approved target matrix is encoded in the shipped manifests and tested:
Sudoku, Nonograms, Sokoban and Zip support Reset; Minesweeper and 2048 do not.
2048 declares no Share or Play Seed. Hints are strategic for Sudoku and
Nonograms, next-step for Zip, and absent elsewhere. All six declare test
completion and reader-mode support. Player migration phases must make the
runtime/player behavior match these declarations. Phase 1 did not change the
players; Phase 2 implemented Sokoban's runtime gameplay shell, Phase 3
completed its migration and Phase 4 completed Sudoku's. The other four games and
remaining surfaces follow in later phases.

## Standard controls and runtime modes

The fixed standard control declaration is `back`, `autoSolve`, `reset`, `share`
and `pauseResume`. The shared design system also provides the strategic hint
trigger and single compact header-slot panel: lightbulb, technique title,
dedicated title-row close, explanation, bottom previous/next arrows with
centered stage dots, a circular forward-arrow cooldown ring, optional final
action and open, reopen, highlight and shake feedback. Arrows have no separate
backgrounds/borders and are hidden without shifting layout at the ends. There
is no carousel, neighbouring preview, padlock or swipe resistance/bounce. Simple
horizontal swipes, previous and keyboard left/right revisit already-revealed
stages; only the forward arrow can unlock a new revealed stage. The panel has no
visible numeric countdown, drag handle or hints-used counter, and Close/Escape
dismiss only the panel. Games own the solving logic, explanations, hint
identity, stage content and highlighting, validation, revealed/viewed/open
state, stage counts, configurable per-stage cooldown durations/policy,
accounting and persistence of hint state in their attempt saves. Sudoku uses
that shared presentation from Phase 4; Zip's next-step hint and Nonograms'
existing hint presentation stay unchanged until their own phases.

It also supplies the standard gameplay page shell and header. The runtime
renders them: the game name is the primary heading, the
subtitle carries the mode, difficulty, pack/level and applicable board metadata,
and the optional timer and score appear only when applicable. Timer and score
stay local to the runtime, so the platform needs no continuous message for
them. The platform top bar, pause screen, dialogs, result sheet and shared
navigation remain platform-owned. This is shared presentation, not a new
runtime field or message. Back, Auto Solve and Pause/Resume are literal `true` because
the product owns them; Reset and Share follow their capability declarations.
Test completion is test-environment only and is a platform-authorized command,
not a player-facing game control.

Runtime modes currently are:

- `gameplay` (required);
- `review` (required);
- `seed-review` (internal level preparation; required for Play Seed and for
  runtime-generated gameplay; may exist without Play Seed or Share);
- `guide-demo` (only when guide sections reference demos).

There is no mode for test completion, demo saves or public arbitrary features.
Mode-specific operation restrictions are enforced by the runtime protocol:
only gameplay may create or change saved attempts, results, milestones or new
games; review, seed-review and guide-demo are inert for state changes. The
platform also restricts mode-specific commands and runtime control requests.
The platform surface for a mode is still being migrated game by game.

The seed-review mode is the generic internal level-preparation mechanism. It is
independent of the user-facing Play Seed and Share surfaces. The platform
supplies a game seed, generator version, generation options or existing
approved level data in `seedInput`; the runtime reports the prepared level with
the `prepared` message only in this mode. The platform owns Quick Play, Play
Seed, Daily challenges, the seed-review screen and the handoff into gameplay or
review. The preparation runtime is headless: the platform does not show a
player-visible board preview. The runtime does not create or change platform
attempts, results, milestones or new games in seed-review. See
[Level preparation handoff](#level-preparation-handoff).

## Level preparation handoff

Runtime protocol version 2 adds one runtime-to-platform message, `prepared`,
allowed only in `seed-review`. The host supports contract version 2; the
package format remains version 1. `seedInput` carries either a player seed
`code`, or a raw `seed` with a generator `version`, plus optional `board`
generation options. The handoff is generic: the same mechanism supports
randomly selected or generated Quick Play seeds, player and Daily seeds,
game-specific generation options and existing approved level data, including
pre-generated pools. Approved level data is used without unnecessary
regeneration. The runtime reports the complete level envelope and the platform
validates it before gameplay or review.

Preparation is independent of Play Seed and Share. `seed-review` may be declared
and used without either; a game that offers Play Seed still requires it. The
platform retains the user flows, server validation, offline packages and safe
package updates. No extra runtime mode was added for this handoff.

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
still use its own custom properties and reader fallbacks. Sokoban's game CSS is
bundled into its runtime package from Phase 3 and Sudoku's from Phase 4, while
the platform theme CSS for runtime games is generated from the manifest palette.
Legacy games keep their browser CSS until their phases.

Runtime-migrated game routes use the manifest game surface. The game menu, the
game page frame and the isolated runtime share that background, and the platform
app shell takes the same palette while inside the game route. The Library keeps
the Aviarium theme. The shared runtime base paints the surface, so the embedded
game never shows the browser's default iframe canvas. The platform `--game-page`
token is this game surface, not a separate Aviarium page fill.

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
framework. Runtime games provide their demo content in the runtime package;
Sokoban runs its guide demos in the isolated guide-demo mode from Phase 3 and
Sudoku from Phase 4. Legacy games continue to use their browser guide
components until their phases.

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
fetched from same-origin URLs. Sokoban is packaged this way from Phase 3 and
Sudoku from Phase 4; the other four games remain on legacy source entries until
their phases. Shipped manifests declare runtime contract version 2 and
host-compatible supported versions [2]. The package format remains version 1.
Sokoban's and Sudoku's package versions are 2 because their runtimes use the
prepared-level handoff.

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
omitted rather than rendered raw. Sokoban supplies level width/height facts and
checkpoint attempt facts, including moves, pushes, undos and difficulty.
Sudoku supplies authored pack-level difficulty facts, pack difficulty-range
facts and completion `hintsUsed` facts; Quick Play and challenge levels keep
their existing title/difficulty presentation so leaderboard rows do not repeat
the board's difficulty. History and pack surfaces render the declared level
facts, and leaderboard results retain the completion facts in
`leaderboard_results.presentation` (migration 040) so the generic platform
annotations can render them. Sudoku's hint annotation uses the declared
`Hints used` fact. Game phases own the fact keys they declare in their
manifests.

Pack endpoints include the server-materialized pack levels and their
platform-resolved leaderboard board keys with the pack revision. The browser
caches them with the pack, so shared pack surfaces and offline playback do not
execute a game definition. Legacy browser adapters may still compute levels
when a cached revision has no server snapshot; runtime-migrated games use the
server data. This is platform pack data, not a new game-facing contract.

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

- `apps/server/src/cartridge-adapters.ts` + `game-registry.ts`; Sokoban's and
  Sudoku's game packages are still imported by the server adapter for
  validation and generation.
- `apps/web/src/cartridge-definitions.ts` + `game-definitions.ts` for the four
  games whose browser adapters have not migrated yet. Sokoban and Sudoku are
  absent from this legacy map; the registry composes them from their manifests
  and runtimes.
- `apps/web/src/registry.ts` composes runtime-game metadata and the remaining
  legacy presentations.
- `apps/web/src/cartridge-host.ts` and `CartridgePlayer.tsx` for the isolated
  runtime host and platform gameplay shell, driven by the manifest runtime data.

Adapter metadata is validated against the manifest (id, title, description,
e-reader flag, input modes, beta status and game contract version). Runtime games
are validated through manifest-derived metadata stubs, so the browser does not
import their game definitions. Scoring and generation metadata, the game-owned favorite preference key and the
platform theme CSS for runtime games are generated at build time from the
existing game definition and manifest palette; this is a platform build step,
not a new game obligation. The favorite key preserves existing Library favorites
when a legacy game migrates (Sudoku keeps its historical `favorite` key). Generated registration order is the manifest registration order;
visible Library and leaderboard lists continue to sort by localized title as
before.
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
corresponding registration entries. An existing game whose non-gameplay surfaces
have not migrated still needs its transitional legacy web adapter. A fully
migrated runtime game such as Sokoban or Sudoku has none. The boundary test rejects a
platform module that imports a game package or game UI outside the declared
adapters.

## Automated enforcement

The migration adds these checks:

- **Generation and validation:** `npm run cartridges:check` runs
  `scripts/generate-cartridges.ts`; the build, unit tests and repository test
  fail if the generated registry is stale, a manifest is invalid, a referenced
  asset is missing, a capability contradicts a control/mode/menu declaration,
  a locale key is missing, a source key is raw, or a version is incompatible.
- **Registry validation:** duplicate ids/orders, duplicate options/resources,
  invalid defaults, unknown/duplicate guide demos, unsupported capability
  fields, invalid/cyclic/unsatisfiable Quick Play dependencies and
  inconsistent dependency defaults fail closed.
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
  `var(...)` platform palette tokens. For runtime games it checks the generated
  platform theme CSS and the theme blocks bundled in the runtime package.
- **Demo consistency:** the repository test compares manifest demo references
  with the legacy adapters' exported demo maps or the runtime package's demo map.
- **Data-only registration:** the repository test verifies the generated
  registration and game-metadata files have only type-only imports, no
  functions, no callbacks and no executable values.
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
- **Sokoban migration:** `tests/sokoban-smoke.mjs` covers Quick Play, seed review
  and board overrides, seed replay, controls, result standings, declared
  leaderboard facts and runtime guide examples.
- **Sudoku migration:** `tests/sudoku-smoke.mjs` covers worker-backed Quick Play
  generation without a server call, platform Reset/Pause/Resume, seed review
  validation, the simplified shared strategic hint panel through its stages and
  independent cooldowns, dismiss/reopen and unrelated-move behavior, hint-state
  persistence across full close/offline resume, feedback, accounting, layout
  stability and both number-pad layouts; Share code replay,
  Auto Solve, the result sheet and pack progression.
- **Development packages:** `apps/web/vite.config.ts` serves the built packages
  and verified metadata in Vite development, and the same client verifies them
  through Cache Storage before a runtime starts.

The Phase 2 browser checks are desktop Chromium against the production build.
The mandatory Android/iOS installed-PWA real-device gate was owner-confirmed
before Phase 2 approval. Phase 3 and Phase 4 use the same production build and
browser suite; owner manual preview and device playtesting remain the human gate
and are not claimed by the automated checks here.
