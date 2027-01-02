# Game contract

The executable `GameDefinition` is the shared semantic contract for gameplay,
generation, save validation, packs and results for every game. Its data-only
discovery surface is the cartridge manifest described in
[the cartridge contract](cartridge-contract.md). Every game uses the packaged
cartridge runtime; game code runs only inside the isolated runtime host.

The platform builds its server games from the registry and injects that view
into progress, leaderboards, packs, auth, app and migration. No platform module
imports a global game map. The definitions drive packs, saves, leaderboards and
generated levels at runtime. Daily challenges derive their eligible games from
`GameRegistry.challengeCapable()`. Effective pack rules reach
`leaderboard.result`. Generic `/api/games/:game/quick-play` and
`/api/games/:game/levels/:id/:revision` endpoints use the definition.
On the web, board identity, initial save creation and pack level materialization
are platform-owned; runtime games use server-materialized pack levels and board
keys cached with the pack. Game metadata and shared-surface presentation come
from the manifest, and the runtime host composes the gameplay surface.

Contract changes follow [the cartridge contract governance](cartridge-contract.md#contract-governance).
Approval of a new game or a PR does not authorize a contract change.

The target is simple: a new game supplies **gameplay and any built-in level
packs**. The platform supplies everything around it.

## What a game provides

`packages/game-sdk/src/game.ts` defines the contract. The minimum `GameDefinition`
for every game is `contractVersion`, `id`, `meta`, `scoring` and `play`; the
other members, including `packs`, are optional. A new game also requires a
manifest and a self-contained runtime entry. A new game must not add a browser
adapter.
A `GameDefinition` has:

- `id` and `meta` — required; title, description, e-reader/input metadata.
- `scoring` — required; the primary result measure's localization key, `time` or
  `number` format, and `lowerIsBetter` direction. This is the one main scoring
  model the result sheet uses; leaderboard registration remains separate and
  can have more than one board.
- `play` — required; the save codec:
  - `save.schema`, `save.create(level, context)`, `save.validate(attempt, level, context)`;
  - `rules.schema` and `rules.defaults` for the level's effective rules.
- `packs` — optional; omit it entirely when the game has no packs. A game that
  offers packs supplies:
  - pack manifest/draft/published schemas;
  - `verify(pack, prior)` for built-in pack validation;
  - `materialize(pack)` to level rows;
  - built-in packs. The manifest `packs` capability and `packs` menu action must
    agree with whether the game supplies this member.
- `generation` (optional) — the Quick Play/challenge generator:
  - option schema, defaults and form fields;
  - pure `generate(seed, options)`;
  - optional `materialize` for historical generated-level ids;
  - optional `verify`;
  - optional `rate` plus `ratingTiers` for a measured difficulty pool. The
    platform rates generated levels, fills the rated seed pool, serves seed
    lists, and lets a challenge request a tier. Games without `rate` keep the
    old unrated generation path;
  - optional `seedForTier(tier, nonce)` when the board also depends on a
    generation option, so the pool's seed column can rate every tier;
  - optional `ratingTierKey` naming the challenge option group that selects
    the tier (default `tier`);
  - optional `describe(level)` for Quick Play mutation extras; this is a
    compatibility hook for historical generated levels, not needed by a new
    runtime game.
- `leaderboard` (optional) — result interpretation. Without it the game has no
  leaderboard boards or menu action, but its runtime still submits the result
  sheet's primary measurement. Supplying both `generation` and `leaderboard`
  makes the game challenge-capable. Result interpretation:
  - optional `cooldown: false` when every completed run should post instead of
    hiding a repeat of the same start inside the platform window. Omit it to
    keep the 30-day per-puzzle cooldown;
  - optional Quick Play boards; board metadata may include a generic
    `variation` classification token and a `variationLabel` message key. The
    platform renders that label generically instead of interpreting dedicated
    game-specific flags such as a color flag;
  - optional board key/parse overrides;
  - `result(level, attempt, rules)` returning `value`, `unit`, `aids`,
    `rulesVersion`, `puzzleContent` and an optional seed code;
  - optional `extraResults(level, attempt, rules)` for additional boards whose
    results can be recorded before completion. Each returned `GameBoardResult`
    names its own board and uses the same value fields as `result`. The platform
    records each result once per save and board and still writes the primary
    result only when the attempt completes.
- `preferences` (optional) — the game's gameplay preference schema. Library favourites are platform-owned and must not be declared here.
- `challenge` (optional) — daily defaults and future option groups. Supplying
  `generation` and a `leaderboard` is what makes the game eligible for the
  challenge scheduler.
- `presentation` (optional) — data-only level/pack presentation-fact hooks.

Every game supplies a self-contained runtime entry for the gameplay surface,
plus artwork and presentation metadata from the manifest. It must also supply
structured, localized guide content and the `how-to-play` menu action; the
manifest's `guide` capability flag must be true. Written guide
content is rendered by Aviarium from manifest data, including offline, without
starting the runtime. Interactive demonstrations are optional; a game that
declares demos needs game-owned implementations and the `guide-demo` mode, while a
game without demos needs no demo components, mappings, placeholders or
`guide-demo` mode. A game supplies no browser player, menu, seed, guide-demo or
offline bridge. The runtime submits data-only results
to Aviarium's
[result sheet](result-sheet.md); it does not render the sheet, success panels,
metrics, actions or celebration.

## Labels, messages and errors

A human-readable label or message has one owner:

- Aviarium owns text authored for its own components and standard vocabulary
  (for example Pause, Back, Continue, Hints, Difficulty, Variation, Time and
  Score). Those strings stay in the platform dictionary.
- The game owns content it authors even when a platform component renders it:
  title and description, guide, option and challenge-option labels, board and
  variation labels, built-in pack and level titles, custom scoring or
  presentation labels, validation error text and translations. Those strings
  stay in the game's locale resources.
- A platform component that renders game content does not take ownership of the
  content. A game dictionary must not duplicate platform labels.

Every label field in a `GameDefinition` is a localization key. A game-specific
key must exist in the game's locale resources; a standard platform key resolves
from the platform dictionary. The browser resolves game-owned keys with the game
scope, so a game can update its own labels without editing platform translations.
The platform dictionary does not contain game-authored labels or game names in
its copy.

`GameRuleError` codes separate the same way:

- Codes present in the platform `apiMessages` catalog are shared platform rules:
  pack validation, challenge generation, level revision checks and similar. They
  keep platform translations.
- Any other code is game-owned. Its English message, keyed by the code, belongs
  in the game's locale resources; other locale entries may translate it. The
  platform's validation envelope returns HTTP 422 with `game`, `code`, `values`
  and an English fallback. The browser resolves the game's localized dictionary
  and falls back to a generic platform message when a game entry is missing.
  Unknown game codes that reach this envelope do not become 500 responses.

Game artwork, built-in pack covers and chapter art and runtime resources must be
inside the game package. A built-in pack's `coverFile` and `chapterCoverFiles`
are repository paths under that package's `pack-art/` directory; the build
embeds them into pack data for offline use. A game's credits and legal notices
belong to the game, not the platform About page. A game-specific third-party
dependency is declared in that game package's `package.json`, not the platform
root; shared framework dependencies remain platform-owned.

## Level identity

A `GameLevel` id is global in one Aviarium database. One game owns it. The same
game may publish several revisions under that id; a different game cannot use
the same id, even at a different revision. Migration 045 records the owner and
the database rejects a second game's claim.

New generated and built-in ids should use the game id as a prefix. The platform's
default generated and challenge ids already do, and pack ids are globally unique.
Existing ids are not renamed because save formats, completions and leaderboard
rows depend on them. Because an id belongs to one game, completions, hidden
entries and challenge slots can continue to key on `level_id` plus revision.

## Attempts, active time and runtime boundary

Every attempt is a `GameAttempt` and carries `game`, `level`, `levelRevision`,
`ruleset`, `format`, `elapsedMs` and `completed`; `completedAt`, play options,
`packRevision`, `ended` and `resumable` are optional. `completed` records a
completion for completion history and leaderboard eligibility. The game also
declares whether gameplay has ended with `ended` (defaults to `completed`) and
whether the attempt can continue with `resumable` (defaults to `!ended`). A loss
or other non-completion game-over sets `ended: true` and `resumable: false`
without pretending it completed. The platform never interprets game-owned fields
such as remaining lives to make that decision. The platform separately records
the origin cartridge package version when the attempt's first checkpoint is
stored; resuming it with a newer package does not change that origin.

`elapsedMs` is **active gameplay time**, required for every game. It advances
while gameplay is active and stops during platform pause, dialogs/visibility
suspension and after completion; resuming continues the same attempt and time.
The game owns the measurement; the platform stores and reports it and validates
the save shape, but does not infer or recompute it from wall-clock time. The
timer may be hidden or absent as a
presentation choice, and whether the primary score is elapsed time is a separate
scoring choice; neither may stop or suppress recording `elapsedMs`. See the
Pause and resume rules in the [cartridge contract](cartridge-contract.md#standard-controls-and-runtime-modes)
and the required `GameAttempt` fields in
`packages/game-sdk/src/progress.ts`.

The manifest and `GameDefinition` are the static build/server-side contract. At
runtime the host sends `init` (mode, level/pack, optional restored save,
preferences/play options, locale/theme/resources, capabilities/controls, test
and challenge flags, seed input), `command` for platform-owned actions
(`pause`, `resume`, `suspend`, `reset`, `testComplete`, `requestShare`,
`checkpoint`, `newGame`, `shutdown`), `settings` updates and checkpoint `ack`
replies. Runtime preferences are limited to the active cartridge's declared
gameplay settings, captured play options and challenge rules; profile favorites
and unrelated platform settings are not exposed. The runtime sends `hello`, `ready`, `status`, `checkpoint`, `result`,
`milestone`, `share`, `prepared`, `controlRequest`, `newGame`, `error` and
`closed` as applicable. The host persists the game-owned checkpoint after validating its game, level,
revision and ruleset identity, validates prepared/new-game level ownership, and
owns the result sheet; the runtime never gets platform DOM, storage, cookies or
a general-purpose fetch, only its declared package resources and worker sources.
Back waits for the runtime's bounded final checkpoint and the platform's local
persistence chain, but not for network synchronization. Meaningful progress must
be local before navigation completes.
The full message timing and purpose table is in the
[cartridge contract](cartridge-contract.md#runtime-protocol-summary); the exact
schemas are in `packages/cartridge-runtime/src/protocol.ts`.

## Personal best

A game does not calculate or persist a personal best. The platform reads the
viewer's active best on the game's primary leaderboard board and supplies it as
one optional `personalBest` number in runtime init. The game still decides its
own celebration rules and comparison equality; the platform does not send a
new-best boolean. The source is the same leaderboard best the result sheet uses,
so it requires no additional game-side scoring model, save field or leaderboard
declaration.

The platform applies the game's declared comparison direction. A golf score can
be lower-is-better and a survival time can be longer-is-better; the game declares
that through its scoring/leaderboard rules and the platform ranks the board
accordingly. A game with no leaderboard, local-play profiles, daily challenges
and replays receive no personal-best input. Only active results count, and an
offline value is limited to the last successfully fetched/cached result and is
cleared when a beta game's release retires its progress. A subsequent result
that the leaderboard hides (cooldown) or removes is not part of the supplied
value; the game's own celebration comparison with the previous active value is
not overridden by the platform.

The legacy `bestMs` and `bestScore` init fields are deprecated compatibility
aliases for packages built before `personalBest`; current games use
`personalBest` only.

## Presentation ownership

Aviarium owns the shared player experience. Its markup, layout, CSS, responsive
behaviour, focus, and reader/reduced-motion handling are platform code. This
covers the Library and its cards, the Library hero, the game menu, Continue,
the How to play page, the result sheet, leaderboards, Challenges, pack chrome,
and the gameplay top bar, pause presentation, dialogs and share sheet. The
player-facing Library card is rendered by Aviarium from the game's metadata and
artwork; no game supplies a card component, card markup, or card CSS.

A game supplies content and the game-wide data the platform renders: its id,
title, description, artwork asset paths, concrete theme palette tokens for
platform surfaces, its isolated runtime content, required written guide content
and optional interactive examples, and the rule and result data in its
`GameDefinition`.
The runtime is game content rendered inside a platform-owned opaque surface; it
may use shared game-agnostic design-system components but not platform internals.
Live preview components are not part of the contract: shared surfaces use static
manifest artwork.

The shared design system (`packages/cartridge-design-system`) is game-agnostic
runtime UI bundled into each cartridge package. It owns the standard gameplay
page shell and `GameplayHeader`, conventional button variants and active/disabled
styling, shared labels, the game-placed strategic hint trigger, and their
responsive, reader, reduced-motion and accessibility behavior. It owns no game
rules, content, stage logic, hint validity, scoring, state or persistence, and
it is not a platform presentation registry. Aviarium owns the platform chrome,
menus, top bar, result sheet, leaderboards and Challenges, and it now renders the
strategic hint panel itself from the player shell using the game's typed hint
snapshot and playable-area boundary (runtime protocol v3). Games keep hint
content/policy, the board, controls and game-specific content inside the
runtime.

Manifest palette tokens consumed by platform-owned surfaces must be concrete
colours; they may not depend on CSS custom properties that exist only in game
CSS. The platform top bar, pause presentation and dialogs use those tokens
directly. Game CSS may define its own internal custom properties inside the
isolated runtime document and may use platform state attributes as context (for
example `.app.reader`), but game CSS does not enter the platform document and
must not target platform chrome such as `.game-card`, `.game-menu-*`,
`.continue-*`, `.hero-*`, `.game-guide-*`, `.result-sheet-*`, `.challenge-*`,
`.leaderboard-*`, `.game-navigation`, or `.seed-share`. If a platform surface
needs per-game presentation beyond the documented artwork and palette tokens,
implement it in platform CSS as a platform feature.

The [result sheet](result-sheet.md#what-a-game-submits) is the model for a
data-only platform surface: games submit facts and intent, and Aviarium renders
the presentation.

## Game menu UX contract

Use this layout for new games and for the shared menu redesign. The platform
owns the layout, navigation, markup, and CSS. Each game supplies its title,
artwork, concrete light and dark palette tokens, any supported e-reader
presentation, structured [How to play instructions](interactive-game-guides.md),
and declared presentation facts for shared surfaces. Aviarium applies the
palette to the menu; the game does not supply menu selectors or layout. A title mascot, when
supplied, should use the game palette and have a distinct, recognizable
silhouette. Keep the title legible at narrow widths with or without the
artwork. See the [game menu and Library design reference](game-menu-design.md)
for the current mascots, catalog-card artwork, and responsive checks.

Use one column in this order:

1. **Title.** Aviarium applies the game's palette to the menu and its related
   screens; the game does not supply their styling.
2. **Continue.** Put saved games and the open daily challenge in one
   horizontally scrollable row. The daily challenge comes before the save list
   at the far left. Order saves by recency. Keep the challenge visually distinct
   with its own artwork and label. Offer a **View challenges** action that opens
   the Challenges page, where the player chooses a game to start or resume; do
   not launch the first unresolved challenge directly from the card. Omit the
   card once every slot is completed, so a finished day leaves no daily card
   behind. Results stay on the Challenges page. Show friends who have finished
   when that information is available. Give the row keyboard and touch scrolling
   affordances, and keep full card labels and actions reachable at narrow
   widths and with enlarged text. Omit the row when it has no cards.
3. **Quick Play.** Show the game's board-generation choices (such as variant and
   difficulty) where supported and collapse any remaining generation options.
   Remember the last Quick Play choices as defaults for the next new puzzle.
   Store the selected generation choices with the generated puzzle so a saved
   attempt reopens with the same board. Personal gameplay settings belong in the
   platform-owned Game settings surface, not here. Packs and daily challenges
   use the rules supplied by their source.
4. **Play a seed.** For a game with Play Seed support, show the raw-code intake
   only. The platform debounces the code, the cartridge validates and prepares
   it, and the screen shows the cartridge-supplied game/variant/difficulty
   information before Start. Do not show a board or gameplay-option editor;
   sender options are ignored and the receiver's settings are captured when the
   attempt starts. No attempt exists before Start. Preparation failures are
   bounded and offer Retry.
5. **Packs, Leaderboards, History, How to play.** Keep this order. Show Packs,
   Leaderboards and History when supported; How to play is required for every
   game. Packs opens a catalog, then an illustrated chapter
   overview and its trail. Use the pack's artwork to set the scene, and let the
   trail alternate sides as the stops climb upward from the start. Open the
   trail at the current stop and explain how locked stops open. When there is no
   generated play, make Packs the primary starting action for pack content. The same menu works with Quick Play,
   Play a seed and the generated Daily Challenge tile omitted.

Use static manifest artwork for recognition on shared surfaces. The platform
does not start a game component to render a thumbnail. Keep the puzzle name,
progress, and action in readable text beside the artwork.

## Quick Play, Game settings and shared seeds

Personal gameplay settings are declared through the manifest's data-only
`options.playOptions` and edited in Aviarium's platform-owned per-game **Game
settings** surface. The platform persists them per player and game, captures the
receiver's current values into new attempts, and keeps each existing attempt's
captured values. Pack and Challenge rules still override aids they disable. The
legacy flat preference keys remain a read fallback; Game settings is not a
manifest menu action.

Quick Play exposes the game's board-generation choices where they exist and
keeps other supported generation options in a disclosure. It does not expose
personal gameplay switches; those are on Game settings. The platform remembers
the last Quick Play generation choices per player and game and stores the
selected generation choices with the generated puzzle. The attempt captures the
receiver's current gameplay settings. Packs and daily challenges use the rules
supplied by their source.

Play Seed is a platform-owned raw-code intake screen. It debounces the code,
remounts preparation for each request, lets the cartridge validate and prepare
the code, and shows only cartridge-supplied game, variant and difficulty
information. It has no board or gameplay-option editor. Sender gameplay options
in a shared code are ignored; the receiver's current settings are captured when
the attempt starts. No attempt exists before Start. Preparation is bounded,
explains failures and offers Retry; malformed, wrong-game, unsupported-version
and invalid-option codes fail closed. A prepared result must never overwrite a
newer request.

Seed sharing uses one platform-owned, versioned format: `AVS1.` followed by a
URL-safe JSON payload carrying the game, generator version, raw seed, board
settings and sender options. A game validates its board settings against its
generation schema. A game with no board settings (Zip derives the board from
the seed) may expose an empty field list and a seed summary. A copied code
reflects the sender options actually played; the receiver ignores those options
and captures its own settings. The game owns the code's content and validation;
the platform displays and copies it without interpreting its game payload.

## What the platform owns

- Markup, layout, CSS, responsive behaviour, focus, and reader/reduced-motion
  handling for the Library and its cards, the Library hero, the game menu,
  Continue, the How to play page, the result sheet, leaderboards, Challenges,
  pack chrome, and the player shell. See
  [presentation ownership](#presentation-ownership).
- Routing, navigation, library/catalog, the game menu, and the player shell.
- Pack tables, revisions, ordering, artwork, built-in seeding and pack progress.
- Leaderboard tables, board keys, cooldowns, moderation, avatars and the
  after-game context.
- Saves, local-first sync, resume, conflict copies and offline cache.
- Daily-challenge series, occurrences, slot selection, attempts, boards,
  history and replay.
- Admin settings, localized messages and API error envelopes.

A game must not add its own pack table, leaderboard table, route for resume,
result screen, or challenge scheduler. It must not return a board key from a result; it returns a
`GameResult`, and the platform assigns `level:`/`quick:` or
`challenge:<slotId>`.

## Registry

`apps/server/src/game-registry.ts` builds the runtime registry:

```ts
const registry = createGameRegistry([sudokuGame, nonogramsGame])
```

`validateGameRegistry` fails startup for duplicate ids, a contract version
mismatch, a missing save contract, a missing primary scoring model, or a built-in pack whose game id does not
match. `challengeCapable()` returns games with both a `generation` declaration
and a leaderboard result, because daily challenges need a comparable result.

A package-backed third game in `packages/game-fixture` is the proof: it is
discovered, becomes challenge-capable, and reaches the server compatibility map
and challenge derivation without a platform edit. `createServerGames(registry)`,
`challengeGamesFromRegistry(registry)` and `makeApp(registry)` are injectable.
`tests/platform-fixture-smoke.mjs` runs the fixture through real HTTP paths:
generic Quick Play, progress/save, leaderboard board, challenge slot and
challenge board.

## Adding a game

1. Create the game package with its level and attempt codecs, rules, and the
   supported content and result capabilities.
2. Add a data-only `cartridge.manifest.json` and its game-owned locale
   resources under the package. Declare its capabilities, theme tokens, options,
   required guide content, artwork and runtime metadata.
3. Add the `GameDefinition` (see `packages/sudoku/src/game.ts` for the adapter
   pattern). Keep existing save formats, level ids, board keys and puzzle
   digests so old attempts and leaderboard rows stay valid. Choose new level ids
   in the global namespace, preferably with the game id as a prefix; another
   game cannot own the same id.
4. Add the self-contained runtime entry under `packages/<game>/runtime/` and
   declare it with any workers/styles/resources in the manifest. Apply the
   [game menu UX contract](#game-menu-ux-contract) to the capabilities the game
   supplies. Shared surfaces read manifest data and declared presentation facts.
   Written guide content is required; guide demos and presentation-fact hooks
   are optional capability-dependent additions.
5. Add the definition to the server adapter map in
   `apps/server/src/cartridge-adapters.ts`; the server registry, compatibility
   views and build-time game metadata derive from it and the generated
   manifests. Do not add a browser adapter, an executable presentation registry,
   an offline asset entry or an import outside the declared adapter. After all
   required files, assets and this server adapter registration exist, run
   `npm run cartridges:generate`; do not hand-edit the generated registration.
6. Run the cartridge checks, architecture/game-contract tests, parity tests and
   browser suite. The data contract is in
   [cartridge-contract.md](cartridge-contract.md).

No pack, leaderboard, resume, routing or challenge file should need a game-id
branch. If one does, the contract is missing a hook.

## Current implementation and compatibility

- All shipped games use packaged runtimes: Sokoban, Sudoku, Nonograms, 2048,
  Zip and Minesweeper. No game has a browser implementation outside its runtime
  package.
- 2048 has no user-facing seed sharing, Play Seed, seed codes or exact-board
  replay; deterministic seeds remain internal and server-validated. Minesweeper
  has Share, Play Seed and seeded Quick Play, and no Reset.
- The server compatibility map is injected and definition-backed. A new game
  supplies a `GameDefinition` through the server adapter map. Studio authoring,
  its draft/publish APIs, pack import/export and the old Sudoku routes are
  removed. Existing authored revisions, hidden packs and draft rows remain
  stored.
- Daily challenge inclusion is derived from `GameDefinition.generation` and
  `leaderboard`; there is no per-game challenge adapter.
- Generic Quick Play and level endpoints serve the web and tests. Server pack
  responses include materialized levels and board keys so runtime games need no
  browser definition.
- `packages/game-fixture` proves that a new game can be added through its
  manifest and server definition without a platform game-id branch.
  `packages/game-tap-three` is the permanent test-environment-only reference
  cartridge; adding it required only its own files and registration
  (`testOnly: true` in its manifest). The source-scan test rejects new game-id
  branches in generic platform modules.
- Beta graduation wipes that game's saves, completions, Challenge attempts,
  leaderboard rows (including Challenge standings) and sync receipts, and
  records the stable release boundary. Published levels and other non-progress
  history are preserved. The platform rejects later progress and results from
  older cartridge versions or beta-era completions, even when they were
  synchronized after graduation; retired offline sessions are dropped locally.
  Graduation itself requires an explicit operator/migration call to
  `graduate_game_to_stable`; no code or flag change invokes it automatically.
