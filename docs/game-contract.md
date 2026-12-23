# Game contract

Status: **provisional during the cartridge migration.** The executable
`GameDefinition` remains the bridge for gameplay, generation, save validation,
packs and results. Its data-only discovery surface is the cartridge manifest
described in [the cartridge contract](cartridge-contract.md); the approved
architecture is [the migration specification](cartridge-architecture.md). The
shared `GameDefinition`, the server game adapters, the game registry and a
fake game fixture are implemented. The browser implementation is now behind the
cartridge runtime for Sokoban and, from Phase 4, Sudoku. The server builds its
compatibility `serverGames` map from the registry and injects it into progress,
leaderboards, packs, auth, app and migration. No platform module imports a global
game map. The definitions drive packs, saves, leaderboards and generated levels
at runtime. Daily challenges derive `challengeGames` from
`GameRegistry.challengeCapable()`; the separate Sudoku/Nonograms challenge
adapters are gone. Effective pack rules now reach `leaderboard.result`; the dead game-specific
server modules are deleted and the pack-content test uses the definition adapter.
The compatibility adapter still wraps the legacy `ServerGame` shape. On the web, board identity, initial save creation and pack level materialization
are now derived from the shared `GameDefinition` (`game-definitions.ts`). The
remaining `WebGame` surface is the player and presentation surface plus pack
presentation labels and the favorite, history and leaderboard-link capabilities
the platform shell reads. Quick Play mutation extras now come from
`GameDefinition.generation.describe`, the level catalog uses the generic
`/api/games/:game/catalog`, and challenge replay uses the generic Quick Play
endpoint instead of per-game code. The game modules no longer own routes: the old Sudoku authoring routes and
pack archive endpoints are removed, and generic `/api/games/:game/quick-play`
and `/api/games/:game/levels/:id/:revision` endpoints use the definition.

Contract changes follow [the cartridge contract governance](cartridge-contract.md#contract-governance).
Approval of a game migration or a new game does not authorize a contract
change.

The target is simple: a new game supplies **gameplay and any built-in level
packs**. The platform supplies everything around it.

## What a game provides

`packages/game-sdk/src/game.ts` defines the contract. A `GameDefinition` has:

- `id` and `meta` — title, description, e-reader/input metadata.
- `scoring` — the primary result measure's localization key, `time` or
  `number` format, and `lowerIsBetter` direction. This is the one main scoring
  model the result sheet uses; leaderboard registration remains separate and
  can have more than one board.
- `play` — the save codec:
  - `save.schema`, `save.create(level, context)`, `save.validate(attempt, level, context)`;
  - `rules.schema` and `rules.defaults` for the level's effective rules.
- `packs` — built-in pack parsing and level materialization:
  - pack manifest/draft/published schemas;
  - `verify(pack, prior)` for built-in pack validation;
  - `materialize(pack)` to level rows;
  - built-in packs.
- `generation` (optional) — the Quick Play/challenge generator:
  - option schema, defaults and form fields;
  - pure `generate(seed, options)`;
  - optional `materialize` for legacy generated-level ids;
  - optional `verify`;
  - optional `rate` plus `ratingTiers` for a measured difficulty pool. The
    platform rates generated levels, fills the rated seed pool, serves seed
    lists, and lets a challenge request a tier. Games without `rate` keep the
    old unrated generation path;
  - optional `seedForTier(tier, nonce)` when the board also depends on a
    generation option, so the pool's seed column can rate every tier;
  - optional `ratingTierKey` naming the challenge option group that selects
    the tier (default `tier`);
  - optional `describe(level)` for legacy Quick Play mutation extras.
- `leaderboard` (optional) — result interpretation:
  - optional `cooldown: false` when every completed run should post instead of
    hiding a repeat of the same start inside the platform window. Omit it to
    keep the 30-day per-puzzle cooldown;
  - optional Quick Play boards;
  - optional board key/parse overrides;
  - `result(level, attempt, rules)` returning `value`, `unit`, `aids`,
    `rulesVersion`, `puzzleContent` and an optional seed code;
  - optional `extraResults(level, attempt, rules)` for additional boards whose
    results can be recorded before completion. Each returned `GameBoardResult`
    names its own board and uses the same value fields as `result`. The platform
    records each result once per save and board and still writes the primary
    result only when the attempt completes.
- `preferences` (optional) — the game's preference schema.
- `challenge` (optional) — daily defaults and future option groups. Supplying
  `generation` and a `leaderboard` is what makes the game eligible for the
  challenge scheduler.

The browser additionally supplies a self-contained runtime entry for the
gameplay surface, plus artwork and presentation metadata from the manifest. A
game still on the transitional legacy path supplies its legacy `Player` and the
remaining menu/seed/guide bridges until its migration phase. The runtime submits
data-only results to Aviarium's [result sheet](result-sheet.md); it does not
render the sheet, success panels, metrics, actions or celebration.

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
platform surfaces, its isolated runtime content, guide examples, and the rule
and result data in its `GameDefinition`. The runtime is game content rendered
inside a platform-owned opaque surface; it may use shared platform-independent
design-system components but not platform internals. Live preview components are
not part of the contract: shared surfaces use static manifest artwork.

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
presentation, a short [interactive How to play guide](interactive-game-guides.md),
and declared presentation facts for shared surfaces. Aviarium applies the
palette to the menu; the game does not supply menu selectors or layout. A title mascot, when
supplied, should use the game palette and have a distinct, recognizable
silhouette. Keep the title legible at narrow widths with or without the
artwork. See the [game menu and Library design reference](game-menu-design.md)
for the current mascots, catalog-card artwork, and responsive checks.

Use one column in this order:

1. **Title.** Aviarium applies the game's palette to the menu and its related
   screens; the game does not supply their styling.
2. **Continue.** Put saved games and the first unresolved daily challenge in
   one horizontally scrollable row. The daily challenge comes before the save
   list at the far left. Order saves by recency. Keep the challenge visually
   distinct with its own artwork and label. Offer **Start challenge** or
   **Resume challenge** while the challenge is open, and omit the card once
   its player has completed it, so a finished day leaves no daily card behind.
   Results stay on the Challenges page. Show friends who have finished when
   that information is available. Give the row keyboard and touch scrolling
   affordances, and keep full card labels and actions reachable at narrow
   widths and with enlarged text. Omit the row when it has no cards.
3. **Quick Play.** Show difficulty where supported and collapse the remaining
   options. Remember the last Quick Play choices as defaults for the next new
   puzzle. Store the selected options with the generated puzzle so a saved
   attempt reopens with the same choices. Packs and daily challenges use the
   rules supplied by their source.
4. **Play a seed.** For a game with shareable generation, show the board settings
   and play options from the code before the player starts. Let players edit
   those choices. Explain when an edit such as difficulty or grid size can
   change the board. A copied code reflects the options actually played.
5. **Packs, Leaderboards, History, How to play.** Keep this order and show each
   entry when supported. Packs opens a catalog, then an illustrated chapter
   overview and its trail. Use the pack's artwork to set the scene, and let the
   trail alternate sides as the stops climb upward from the start. Open the
   trail at the current stop and explain how locked stops open. When there is no
   generated play, make Packs the primary starting action for pack content. The same menu works with Quick Play,
   Play a seed and the generated Daily Challenge tile omitted.

Use static manifest artwork for recognition on shared surfaces. Live
saved-game preview components were removed in Phase 2; the platform does not
start a game component to render a thumbnail. Keep the puzzle name, progress,
and action in readable text beside the artwork.

## Quick Play options and shared seeds

Quick Play exposes the game's board settings where they exist and keeps every
other supported presentation option in a disclosure. The platform remembers
the last choices per player and game, and stores the actual selected options
with each generated attempt so a resumed, reloaded, synced, or reconnected save
keeps the options it was started with. Pack and daily-challenge levels continue
to use the rules supplied by their source; the stored presentation options
never override a rule that disables an aid.

Seed sharing uses one platform-owned, versioned format: `AVS1.` followed by a
URL-safe JSON payload carrying the game, generator version, raw seed, board
settings and played options. A game validates its board settings against its
generation schema. A game with no board settings (Zip derives the board from
the seed) may expose an empty field list and a seed summary. The review screen
must show the parsed game and board,
allow the player to change settings, keep the raw seed text unchanged, warn
when a board setting changes the puzzle, and start only after review. A copied
code reflects the settings and options actually played. Malformed,
unsupported-version, wrong-game and invalid-option codes fail closed.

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
   guide content, artwork and runtime metadata. Run
   `npm run cartridges:generate`; do not hand-edit the generated registration.
3. Add the `GameDefinition` (see `packages/sudoku/src/game.ts` for the adapter
   pattern). Keep existing save formats, level ids, board keys and puzzle
   digests so old attempts and leaderboard rows stay valid.
4. Add the self-contained runtime entry under `packages/<game>/runtime/` and
   declare it with any workers/styles/resources in the manifest. Add the
   remaining menu/seed/guide bridge only for surfaces not yet moved. Apply the
   [game menu UX contract](#game-menu-ux-contract) to the capabilities the game
   supplies. Shared surfaces read manifest data and declared presentation facts.
5. Add the definition to the server and browser adapter maps, and add the
   transitional browser adapter/registration where the legacy surfaces remain.
   Do not add a platform game-id branch, offline asset entry or game import
   outside the declared adapter.
6. Run the cartridge checks, game-contract tests, parity tests and browser
   suite. The provisional data contract is in
   [cartridge-contract.md](cartridge-contract.md).

No pack, leaderboard, resume, routing or challenge file should need a game-id
branch. If one does, the contract is missing a hook.

## Current gaps

- The server compatibility map is injected and definition-backed; the legacy
  `ServerGame` compatibility adapter remains; the web `WebGame` is now
  player/presentation and pack labels. Studio authoring, its draft/publish
  APIs, pack import/export and the quarantined legacy Sudoku routes are removed.
  Existing authored revisions, hidden packs and draft rows remain stored.
- Daily challenge inclusion is derived from `GameDefinition.generation` and
  `leaderboard`; there is no per-game challenge adapter.
- The generic Quick Play/level endpoints are used by the web, tests and old-client
  replacements. The legacy `/api/sudoku/quick-play`, `/api/sudoku/level/*`,
  `/api` pack aliases and old Sudoku authoring routes are removed.
- The web still consumes `WebGame` for the transitional legacy player and
  menu/seed/guide bridges for the four games not yet migrated. Sokoban
  (Phase 3) and Sudoku (Phase 4) run as cartridge packages; their remaining
  non-gameplay surfaces and the other four games are migrated in later phases.
  Board identity, saves, pack levels, catalog and Quick Play extras remain
  platform/definition-owned. Server pack responses include materialized levels
  and board keys so runtime games do not need a browser definition.
- J6 turns the fixture into a package-backed proof and adds a source-scan test
  that no platform module names a game id.
