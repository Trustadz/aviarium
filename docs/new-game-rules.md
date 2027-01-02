# Rules for adding a game

This document is the established checklist for a new Aviarium game. It records
how the platform actually behaves, not an aspirational design. Follow it unless
the owner explicitly approves a platform change. A game that needs a new table,
a new scheduler, a resume route, or a game-id branch in a shared module is a
platform change in disguise; stop and design the missing hook instead.

Read [the game contract](game-contract.md),
[the cartridge contract](cartridge-contract.md),
[the result sheet](result-sheet.md), and
[the architecture](architecture.md#application-and-game-registration) first.
The contract is the interface; this document is the working agreement around
it. The approved gameplay path is a self-contained runtime entry packaged by
`scripts/build-cartridges.ts`, with static manifest artwork. Do not add a
browser `Player`/preview path or an executable browser presentation registry.
**Tap Three** ([`packages/game-tap-three`](../packages/game-tap-three/README.md))
is the minimal mandatory-only reference game and a good starting point for a
new cartridge.

## Minimum requirements and optional capabilities

Every new game must supply:

- a `GameDefinition` with the required `contractVersion`, `id`, `meta`, `scoring`
  and `play` members. `packs`, `generation`, `leaderboard`, `preferences`,
  `challenge` and `presentation` are optional. A game that offers packs supplies
  pack schemas, `verify`, `materialize` and built-in packs; a game without packs
  omits `packs` entirely;
- a manifest with all required fields: `schemaVersion` (currently 3), `id`,
  `order`, `title`, `description`, `input`, `artwork`, `theme`, `capabilities`
  (all mandatory and optional declarations, with the guide flag set to true),
  `standardControls`, at least one `menuActions` entry including
  `how-to-play`, `options`, required `guide` content, `localization` and
  `runtime` metadata. Supply the artwork, concrete theme tokens and game-owned
  locale resources beside it. `beta`, `testOnly`, `betaPacks` and
  `presentationFacts` are optional; Quick Play choices and fields may declare
  the optional `beta` and `requires` declarations described below;
- structured, localized How to Play content and a `how-to-play` menu action;
  the written content must render offline without starting the runtime. Add
  `guide-demo` and demo components/mappings only when interactive demonstrations
  are declared; a written-only guide needs none of them;
- a self-contained runtime entry (plus any declared workers, styles and
  resources) under `packages/<game>/runtime/`, with the required `gameplay` and
  `review` runtime modes. The manifest runtime block declares current contract
  version **3** and `supportedContractVersions: [3]`; package format remains 1
  and the package version starts at 1, increasing when the built runtime changes.
  Add `seed-review` when the game uses platform level preparation (including
  Quick Play and Play Seed), and `guide-demo` only for declared guide demos;
- the server adapter registration and generated manifest registration. A new
  game does not register a browser adapter. The server `GameDefinition` and
  manifest are required contract inputs; the transitional browser maps are not;
- Pause/Resume, test completion, save/restore, completion reporting, the theme
  palette and shared controls. The game records active gameplay time in every
  attempt as described in [the game contract](game-contract.md#attempts-active-time-and-runtime-boundary);
- the shared gameplay page shell/header and standard button variants, and no
  platform game-id branch, platform import, private route/table or game-specific
  copy of platform chrome.

At runtime the host sends initialization, commands, settings, validated
`hintAction` intents (protocol v3) and checkpoint acknowledgements; the runtime
sends readiness/status, checkpoints, results, milestones, share payloads,
prepared levels in `seed-review`, `hint` snapshots (protocol v3), control
requests, new-game requests, errors and closure. The exact direction, timing and
payloads are in the [runtime protocol summary](cartridge-contract.md#runtime-protocol-summary)
and [the game contract](game-contract.md#attempts-active-time-and-runtime-boundary).
The runtime receives no platform DOM, storage, cookies or general-purpose fetch,
only the declared resources and workers of its verified package. The host
supports contract/protocol versions [2, 3] for cached contract-2 packages; a new
game declares contract 3 / supported [3].

No optional capability is required for a new game; How to Play is mandatory, not
optional. Declare `false`/`none` and do not build an optional feature when it is
absent. The optional `GameDefinition` members (`generation`, `leaderboard`,
`preferences`,
`challenge`, `presentation`), manifest capabilities (`reset`, `seedSharing`,
`playSeed`, `hints`, `milestones`, `packs`, `readerMode`, `leaderboards`,
`dailyChallenges`), personal settings (`options.playOptions`), and timer
visibility all have additional requirements when enabled. Manifest capability
obligations are in
[the cartridge contract](cartridge-contract.md#capabilities); the optional
`GameDefinition` members, settings and timer behavior are described in the
[game contract](game-contract.md) and the sections below. In particular:

- `playSeed` requires the `seed-review` mode and a `play-seed` menu action;
  `dailyChallenges` requires leaderboards plus the game's generation and a
  leaderboard result. `guide-demo` and demo implementations/mappings are required
  only when interactive demonstrations are declared.
- A game may be Quick Play-only or pack-only. The `packs` capability is
  optional; when declared, provide verified pack content and the Packs menu. A
  game without packs omits both the capability and `GameDefinition.packs`; do
  not add empty pack stubs.
- How to Play content and the `how-to-play` action are mandatory; the `guide`
  flag must be true. Interactive demonstrations are optional and do not by
  themselves add a gameplay dependency. Reader/e-reader support is optional and
  required only when `readerMode` is declared.
- Timer visibility is an optional presentation setting. Active gameplay time is
  still recorded; see the game contract.
- Do not add hints, packs, leaderboards, seed controls or settings merely to make
  every game look alike.

## 1. Identity and registration

- Pick a stable lowercase id that matches `^[a-z0-9-]{1,64}$`. It is used in
  `/games/<id>`, `/api/games/<id>`, database rows, service-worker caches, and
  asset manifests. It never changes after release.
- The public id may start with a digit, but a CSS class may not. The `theme`
  value is applied as a class name, so a game id such as `2048` uses a class
  such as `twenty48-theme`, never `2048-theme`.
- The game package lives under `packages/<name>` with a private
  `@aviarium/<name>` package name. Shared game code must not import React,
  Fastify, or `pg`.
- Register the runtime game in these places (see the
  [cartridge contract](cartridge-contract.md)):
  1. `packages/<name>/src/game.ts` exports the `GameDefinition`.
  2. `packages/<name>/cartridge.manifest.json` declares the data-only manifest,
     with game-owned locale resources, required guide content and any assets
     beside it.
  3. `apps/server/src/cartridge-adapters.ts` adds the definition to the server
     adapter map.
  4. `packages/<name>/runtime/entry.tsx` (or the entry declared by the
     manifest) supplies the self-contained runtime entry. The manifest declares
     it and any workers, styles and resources.
  5. After all required files, assets and server adapter registration exist, run
     `npm run cartridges:generate` to refresh the generated registration. Do not
     hand-edit `packages/cartridge-sdk/src/generated.ts`. Do not add a browser
     definition or executable presentation registry; the generated manifest
     registry composes every runtime game automatically.
  The boundary test rejects new platform imports outside the declared adapters.
- Supply square Library icons based on the game's banner art for both themes
  through `artwork.appIcon` and `artwork.darkAppIcon` in the manifest. Follow the
  [Library app icon style](game-menu-design.md#library-app-icons) and check both
  variants in the four-column layout on a phone.
- Supply square Continue-card artwork through the manifest's `artwork.continueArt`.
  The shared Continue row renders it for saved-game cards; do not supply a live
  board preview for those cards. The platform derives the Continue label from the
  level and difficulty; do not add per-game label properties.
- Mark a game that is still being tested with `beta: true` in its manifest and
  the matching `GameDefinition.meta`. The Library adds a Beta badge to the card
  art, four-column icon, and game menu. Beta games stay hidden until an account
  enables **Show beta games** in Account settings; test environments default that
  preference on. The flag is per game, so several games can be in beta at once
  without a shared list. Remove the flag when the game is ready.
- Beta content inside a stable game is declared data only, not by marking the
  whole game beta. Put `"beta": true` on the affected Quick Play choice and
  list built-in beta pack IDs in the manifest's `betaPacks`; both follow the
  existing **Show beta games** preference and test-environment default.
  Nonograms is the example: the game stays stable while its Color variation and
  Painted Aviary pack are beta. When the preference is off, the platform hides
  these choices and packs, resolves stale choices to valid non-beta ones and
  does not persist hidden choices. The declaration does not change existing
  saves, shared seed codes, historical results or leaderboard visibility, and
  must not be replaced by a game-id branch or a separate release-status flag.
  Do not change a game's beta/stable status as part of ordinary work.
- Use `"testOnly": true` only for a permanent test-environment reference game.
  The platform hides it from production catalogs, APIs and routes; do not add a
  game-id filter or a second environment flag.
- Library favourites are entirely platform-owned through the `favoriteGames`
  preference. Do not add favourite keys to the game's preference schema or
  runtime preferences. The runtime receives only the game's declared gameplay
  preferences, captured play options and challenge rules. The Library's
  favourites-first toggle orders favourites first without hiding other games.
- Put the self-contained runtime entry at
  `packages/<game>/runtime/entry.tsx` (and workers under the same package) and
  declare it in the manifest runtime metadata. The package directory must be
  the game id or `game-<game-id>`, and every manifest file path, artwork asset
  and runtime resource must stay inside that package. `npm run cartridges:build`
  emits the package; the production service worker caches its generation. There
  is no platform offline asset list to edit.
  Tap Three is the minimal worked reference for a new game. Nonograms is a
  fuller example with a declared Blob worker, guide demo, packs, Game settings,
  Play Seed, shared strategic hints and data-only beta content; its manifest
  and `packages/nonograms/runtime/` demonstrate those optional features.
- No platform module may name the game id. If a shared route or service needs a
  game-specific branch, add a contract hook or a flag instead.

## Removing a game

Removing a game is an unregistration, not a data deletion.

1. Remove the game package and its manifest, and remove its entry from
   `apps/server/src/cartridge-adapters.ts`.
2. Run `npm run cartridges:check` and the normal build. The generated registry
   must contain no entries for the removed game, and no adapter or manifest may
   be left behind.
3. Leave the database rows alone. Saves, completions, leaderboard results,
   Challenge references and other history are retained. The Library and
   Continue row do not offer the absent game, and the current leaderboard
   catalog excludes it. Game-specific history, including old Challenge rows,
   remains stored and may still be visible; it is not playable until the game is
   registered again.
4. If the same game id is registered again later with compatible data formats,
   its retained data becomes reachable again. A genuine data purge is a
   separate operator action, not part of game removal.

The platform must still start with no games at all. A deployment with an empty
generated registry and an empty adapter map is a supported configuration.

## 2. The game owns gameplay, the platform owns the outside

The game supplies:

- `meta` (title, description, e-reader/input metadata);
- `scoring`: the game's one primary result measure, its format, and its
  better direction;
- the save schema, `create`, and `validate`;
- the rules schema and defaults;
- optional generation (option schema, defaults, fields, pure `generate`, optional `rate`/`ratingTiers` for a measured difficulty pool, plus optional `seedForTier`/`ratingTierKey` for option-dependent boards);
- optional leaderboard interpretation;
- optional challenge defaults and option groups;
- optional pack schemas and pack behavior only when the game offers packs;
- a self-contained runtime entry (gameplay surface) that imports shared
  game-agnostic packages, permitted framework libraries and its own code, but
  not platform modules, plus the manifest's presentation copy
  and optional level/pack presentation-fact hooks. Every game supplies structured
  [How to Play content](interactive-game-guides.md); interactive examples are
  optional. The player-facing
  Library card is platform-rendered from metadata and static artwork, not
  supplied by the game; live preview components are not part of the contract.

The platform supplies:

- the Library and its cards, the Library hero, the game menu, Continue, the
  How to play page, the result sheet, leaderboards, Challenges, pack chrome, the
  player shell, and their markup, layout and CSS; the shared gameplay page
  shell/header, the game-placed shared strategic hint trigger and, for games
  that declare strategic hints, the platform-owned strategic hint panel (an
  overlay over the platform top bar and runtime header with compact
  revealed-stage navigation, stage dots and a circular forward-arrow cooldown
  ring). The game supplies the solving logic, stage content and highlighting,
  validation, stage counts, configurable per-stage cooldown durations/policy,
  cooldown enforcement, accounting, persisted hint state and the protocol-v3
  `hint`/`hintAction` handling;
- routing, library/catalog, navigation, the game menu;
- the result sheet, its shared animation, leaderboard comparison, buttons, and
  fold/expand behavior;
- saves, local-first sync, resume, and conflict copies;
- pack tables, revisions, built-in seed publication, and progress;
- leaderboard tables, board keys, cooldowns, moderation, and avatars;
- daily-challenge series, occurrences, slots, attempts, boards, and history;
- admin settings, localization plumbing, API error envelopes, and the generic rated seed pool/worker for games that expose `generation.rate`;

A game must not add a pack table, a leaderboard table, a resume route, a
challenge scheduler, a seed pool table, or a pre-generation scheduler. Expose
`generation.rate`/`ratingTiers` and reuse the platform seed pool instead. If the board depends on a tier option, declare `seedForTier` (tier-encoded seeds) and `ratingTierKey` (the challenge option key) rather than adding a variant column or scheduler.

### Gameplay presentation

- The gameplay page root uses the shared `cds-gameplay-page` shell and renders
  the shared `GameplayHeader` inside the cartridge. The game name is the primary
  heading. The subtitle carries the mode, difficulty, pack/level and applicable
  board metadata, joined compactly. A timer, optional score and optional
  previous best appear only when the game has them; these live values stay in
  the runtime, not in a per-tick protocol message. See the
  [design-system guidelines](../packages/cartridge-design-system/README.md).
- Use the shared button variants: `cds-button--primary` for primary gameplay
  inputs, `cds-button` for secondary actions, and `cds-button` with
  `aria-pressed` for toggles. Do not replace shared border, radius, typography,
  focus, disabled or active-state styling. Games may choose appropriate sizing
  and arrangement for their control layout. Equivalent actions use consistent
  terms such as Undo.
- Do not introduce dedicated statistics cards or redundant progress indicators
  by default. Preserve genuinely necessary game-specific information, such as a
  limited life count, in the compact header context. Do not impose conventional
  buttons on board cells, game objects or mechanics that do not need them.
- Games with multi-tiered/phased strategic hints keep the board and gameplay
  controls bottom-aligned on stacked/portrait and short landscape layouts
  (matching Sudoku and Nonograms) so the playable area above the board is as
  large as possible for the platform-owned hint panel overlay. On wider desktop
  side-by-side layouts the board and controls float vertically centred, with the
  hint panel above them. The platform player CSS owns all outer game spacing and
  the device safe-area insets; the shared `cds-gameplay-page` shell supplies no
  outer padding and no `env()` value. Do not add runtime page padding or a
  runtime safe-area inset.
- Strategic hints use the game-placed shared trigger and the platform-owned
  strategic hint panel (runtime contract/protocol v3). Aviarium renders,
  positions, sizes and styles the panel as a non-modal overlay over the platform
  top bar and runtime header, positioned from the game's `playAreaTop` (the top
  of playable content in runtime-viewport CSS pixels) with an 8px gap above the
  playable content. The panel must not move, resize or cover the board or
  gameplay controls; the board and controls stay interactive. The platform top
  bar and covered notices become inert/`aria-hidden`; the runtime header remains
  `inert`/`aria-hidden`/visibility-hidden. Pause, Reset, Share and the result
  state hide the panel; resume remounts and refocuses it. Escape works from the
  platform panel or gameplay focus and dismisses only the hint; focus moves to
  the panel on open and returns to the gameplay document/trigger on ordinary
  close. Its content scrolls internally on short, reader or 200%-text
  viewports; the panel inherits the host player's manifest theme and maps
  reader-mode tokens. The panel shows the technique title inline bold, followed
  by ` – ` and the explanation in normal weight, an upper-right close, and a
  compact bottom row of previous/next arrows with centred stage dots. There is
  no panel lightbulb (the trigger keeps it), numeric countdown, carousel,
  neighbouring preview, padlock, swipe resistance/bounce or drag handle.
  Navigation arrows have no separate button backgrounds or borders; an arrow
  with no corresponding stage is hidden while the centred layout stays stable.
  The forward arrow carries the circular cooldown ring. Simple swipes, previous
  and keyboard left/right revisit revealed stages only; only the forward
  control can reveal a new stage when the game's cooldown permits.

  The runtime must not render or style a panel. Publish the panel snapshot with
  `client.hint({ open: false })` or `client.hint({ open: true, title, body,
  playAreaTop, ... })` on hint state/content, open/close, stage/cooldown
  start/reset, layout, pause/resume, glow and refused-forward changes; do not
  send per-tick messages. Staged hints include `step`, `revealedStep`, `steps`
  and the cooldown snapshot (`coolingDown`, `remainingMs`, `durationMs`); only
  ephemeral conflict/no-hint messages omit them. Handle `onHintAction`/`hintAction`
  for `close`, `previous`, `next` and `reveal`, enforce stage bounds, cooldown,
  mode/pause state and accounting, and return authoritative state (increment
  `nextShakeKey` when a forward request is refused). The platform interpolates
  the cooldown ring/label locally between snapshots and hides the panel while
  paused/covered.

  Hints never include an action button that applies the deduction or solves the
  cell; the player makes the move themselves. While a hint is open, player moves
  (correct, incorrect, unrelated, notes or undo/redo) never close, replace or
  change it; preserve the original deduction, stage, progression, content and
  highlights. Pressing Hint while open only highlights the panel, and moves
  never start or reset the cooldown. Close/Escape dismiss the panel without
  evaluating or charging it and without correctness feedback; the previous
  deduction stays stored. On the next Hint press, evaluate it against the
  current board: still relevant (including partially applied) reopens it
  immediately at the previous stage for free; fully applied or no longer
  relevant clears it and requests a new hint, respecting any remaining cooldown.
  Reset and puzzle completion (including Auto Solve) clear the hint. Validity
  and resolution stay game-owned; do not add a universal hint-resolution engine.
  Conflict/no-hint/unsolvable messages are not deductions: they are not
  persisted, charged or cooled down, but while open they also stay unchanged
  under moves until closed.

  The Hint button opens or reopens a hint, keeps its active style while the
  panel is visible, always glows the existing panel, never shakes or advances
  while open, and displays a non-numeric gradual cooldown fill on the closed
  button. An unresolved dismissed hint remains immediately reopenable; with no
  unresolved hint, cooldown requests shake and do not start a hint. The game
  owns solving, identity, validity, stage content and highlighting, cooldown
  policy/enforcement, accounting and persistence. Persist the active unresolved
  hint (including its identity), revealed/viewed stages, open/dismissed panel,
  usage and remaining cooldown in the game's attempt save; restore only when the
  saved identity still applies to the restored board, and restore nothing from
  historical saves that lack the state. Hint targets must remain readable with
  automatic or manual candidates: use a subtle contrasting cell background and a
  solid perimeter outline, and emphasize a specific candidate where appropriate.
  Accounting is game policy: Nonograms keeps one `hintsUsed` per newly requested
  hint (not per revealed stage) and an eight-second cooldown on each newly
  revealed stage; do not assume the platform panel dictates one count per stage.
  Zip keeps its own next-step hint presentation and seven-second pause-aware
  cooldown; it does not use the strategic panel. Do not build a universal hint
  engine.

  The full protocol, ownership and compatibility rules are in
  [the cartridge contract](cartridge-contract.md#runtime-protocol-summary) and
  trigger-only component usage in the
  [design-system guidelines](../packages/cartridge-design-system/README.md).
- Completed games keep gameplay controls rendered in place and inactive. Disable
  all game-specific controls and board interaction with real disabled semantics,
  preserve board/control positions and dimensions, and do not remove the control
  region or switch the board layout when the result sheet appears. The shared
  design system owns the inactive visual treatment and the platform owns the
  result sheet and completion lifecycle. Do not make the platform inspect or
  manipulate cartridge DOM.
- The platform owns Share/Reset modal infrastructure: a full-viewport top-layer
  backdrop, background inertness, focus containment, Escape/cancel handling and
  focus restoration. Cartridges must not implement or style these modals.
- The shared game menu keeps Back interactive over decorative title/mascot
  artwork for its complete hit area; do not add game-specific overlays or
  positioning.
- Personal gameplay settings belong in Aviarium's per-game Game settings
  surface, not in Quick Play or Play Seed. Declare genuine settings through
  `options.playOptions`; do not invent settings for a game whose manifest declares
  none, and do not add platform exceptions. The receiver's settings are captured when a new attempt starts;
  existing attempts keep their captured values, and pack/Challenge restrictions
  still override them. Play Seed takes only a raw seed code and lets the game
  validate it; there is no board or option editor and no attempt before Start.
- Declare dependent Quick Play options and beta content in the manifest with the
  approved optional, declarative extensions: per-choice `requires` (approved
  2026-12-22), field-level `requires` for conditional visibility, and per-choice
  `beta` plus manifest `betaPacks`. It is declarative only—no expressions, no separate
  condition system and no rules engine. Every referenced field/value must be
  valid, dependencies must be acyclic, every choice must be offerable and the
  defaults must be satisfiable with beta on and off. Referenced fields must be
  active; an inactive field is hidden and omitted from generation input, its
  defaults/remembered values are ignored, and a field with no offerable choice
  or a multi-choice field filtered to one offerable choice is hidden. The
  platform filters and resolves invalid selections to the nearest valid lower
  choice or default, persists only visible choices, hides beta choices and beta
  packs while **Show beta games** is off, and does not change the game's
  beta/stable status or existing saves, seed codes, historical results or
  leaderboard visibility. Runtime/server validation remains authoritative. See
  [the cartridge contract](cartridge-contract.md#dependent-quick-play-generation-options-conditional-fields-and-beta-declarations).
  Nonograms' Color variation and Painted Aviary pack are beta content, and its
  Grid size field is offered only for Color.
- Isolated guide examples must size to content. The platform host auto-sizes the
  demo frame; do not set fixed example heights or inner scrolling. The main
  guide page owns scrolling. The host mechanism is internal, not a new game
  protocol.
- Game-menu action icons come from the shared platform vocabulary. The Game
  settings destination is platform-owned; do not add it to a game's manifest
  menu-action list.
- The platform top bar, pause screen, dialogs, result sheet and shared
  navigation remain platform-owned. The runtime header does not replace them.

## 3. Save and run semantics

- Every attempt is identified by `game`, `level`, `levelRevision`, `ruleset`,
  and `format`. The save also carries `elapsedMs`, `completed`, optional
  `completedAt`, and optional generic lifecycle fields `ended` and `resumable`.
- `completed` records a completion for completion history and leaderboard
  eligibility. `ended` says the game has ended the run, including a loss or
  other non-completion game over. `resumable` says whether the attempt can
  continue. The platform defaults `ended` to `completed` and `resumable` to
  `!ended`, and never interprets game-owned fields such as remaining lives.
- A terminal result sets `ended: true`; a non-completion game over also sets
  `resumable: false` and keeps `completed: false`. Attempts that are not ended
  remain in the Continue row until the player deletes them.
- `elapsedMs` records active gameplay time for every attempt. It advances only
  while gameplay is active; Pause/Resume, platform dialog/visibility suspension
  and completion stop it, and resuming continues from the same time. The game may
  hide the timer and may use a score rather than time as the primary result, but
  neither choice stops or suppresses `elapsedMs`. The game owns the measurement;
  the platform stores and reports it and validates the save shape.
- Reset means "clear the player's input while keeping the attempt". New game
  means "create a new attempt". Do not overload one for the other.
- A game-over result must be ended. Do not leave a finished board as a resumable
  save; set the generic lifecycle fields accordingly.
- Validate the terminal state on the server, not only in the browser. If a
  score can be forged, include enough information (a move log, a solution, or a
  replayable seed) for `validate` to verify it.

## 4. Seed and generation rules

- A generated level stores its `seed` and `generatorVersion` on the level.
  Reproduction must be pure and deterministic: the same seed, options, and
  generator version produce the same level on the browser, the server, and
  offline.
- The seed must reproduce **everything the player cannot choose**: the starting
  board and the order of generated content. If a game also generates content
  during play, the save must store enough state (usually a move log or a spawn
  count) to reconstruct it.
- Bump `generatorVersion` when generation changes. Old levels and saves keep
  their version and must remain readable. Do not silently change the meaning of
  an existing seed.
- A generated level is persisted once by the platform. The server may
  re-generate it on the first sync of an unknown level; the persisted content
  wins afterwards.
- Seed codes are game-owned. They should be copyable, parseable, and should
  include the generator version when old codes must keep reproducing old
  boards.
- A new game starts from a new seed. If the game offers "play this seed", make
  that an explicit secondary action.

## 5. Results, scores, and leaderboards

- A game that declares `leaderboard` produces its primary `GameResult` through
  `definition.leaderboard.result`; the platform assigns that board key. Without
  `leaderboard` the game has no boards or Leaderboards menu, but its runtime
  still submits the result sheet's primary measurement. A game can additionally
  declare `leaderboard.extraResults(...)` for results that become eligible before
  completion, such as a time to a milestone. Each extra result names its own board
  through `GameBoardResult.board`. The platform evaluates extra results for every
  accepted attempt, including challenge attempts, and stores at most one row per
  save and board. 2048 uses this for its Time to 2048 board while keeping its
  score as the completed-run primary result.
- `GameResult.unit` is `'ms'` (lower is better) or `'score'` (higher is better).
  Use `lowerIsBetter: false` for scores. Both units are stored in the same
  `leaderboard_results` table; `rank_value` already handles the direction.
- `puzzleContent` identifies the exact starting puzzle for the 30-day
  per-puzzle cooldown. It must include everything that makes the start
  different (seed, generator version, size, rules). A repeat inside 30 days is
  saved but stored as `cooldown` and hidden; it does not remove the completion.
  A game whose score varies between runs of the same start may set
  `leaderboard.cooldown: false` to post every completion immediately; 2048 does.
- Boards group results by the game's settings. Quick Play boards normally group
  by difficulty/size; level boards use the exact level revision. The exact
  start is stored separately for the cooldown (when enabled) and for "play this
  board".
- A game normally gets one primary result row per completed attempt. More than
  one board per run is supported only through `extraResults`; do not return two
  primary results from `result`. Board metadata may carry an optional `label`
  message key when two boards share the same settings, as 2048's Score and Time
  to 2048 boards do.
- Ranked results are account-scoped. Do not build a guest or device-only
  leaderboard. The platform supplies the viewer's active best on the primary
  leaderboard board as the optional `personalBest` runtime input. This is the
  same source as the result sheet, not a second ranking system or storage path.
  Local-play profiles, daily challenges and replays receive no input.
- Continue to use the platform moderation flow: an admin removes a result with
  a reason, the player acknowledges a once-only notice, and the completion and
  cooldown stay.

## 6. Game over and result presentation

Use [the result sheet](result-sheet.md). It is the platform-owned end screen
for every game. A game submits data; it does not render a completion overlay,
an inline success panel, metrics, buttons, or an animation.

- Declare the game's main scoring model once in `scoring`. A result submission
  includes an optional localized title, the raw primary value, zero to four
  additional numeric metrics, whether celebration is appropriate, and whether
  the result is ranked. Aviarium supplies the default title, formatting, layout,
  shared animation, buttons, navigation, and leaderboard.
- Additional metrics must describe how the run went and remain independent of
  reaching the goal. Hints used, moves, and undos are good. Cells filled, board
  size, difficulty, and pack names are not additional performance scores.
- Submit `newGame` only as a recipe for a fresh board with the same game, mode,
  difficulty, and settings. Aviarium owns the New game label and chooses whether
  it is the primary action. Pack and daily-challenge results use To pack and
  Show Challenges instead.
- A game over is not a solved puzzle. The game supplies its own title and sets
  celebration off unless the ending genuinely calls for it.
- A new personal best can call for celebration; a loss does not. The platform
  chooses the animation.
- Reaching a milestone (for example a 2048 tile) is not a completed attempt.
  Ask Aviarium to play its shared celebration backdrop and continue the run;
  do not open the result sheet or mark the attempt complete.
- Do not add game-specific actions, headings, stats, or result CSS. The only
  supported result data is the result-sheet contract.

## 7. Daily challenges

Daily challenges are platform-owned. There is no per-game scheduler or
per-game challenge route.

- A game is challenge-capable when it declares both `generation` and
  `leaderboard`. `GameRegistry.challengeCapable()` derives this; do not add a
  challenge adapter.
- A game with `meta.beta` is not challenge-eligible in production, even when it
  declares generation and a leaderboard. `TEST_ENVIRONMENT=true` includes beta
  games so they can be selected and tested. Remove the beta flag before adding
  the game to the live rotation.
- The platform builds the challenge capability with
  `challengeGameFromDefinition`. It reads:
  - `generation.options.fields` for the admin option groups;
  - `generation.options.schema` and `defaults` for generation;
  - `challenge.options` for daily defaults;
  - `challenge.optionGroups` for extra variants;
  - `generation.generate(seed, options)` and `generation.verify` for the
    exact level;
  - `leaderboard.result(...)` for the score or time.
- Adding a challenge-capable game makes it appear in the admin's registered
  games and option groups. It does **not** automatically enter the live daily
  rotation: the rotation is stored in `challenge_series.game_selections`
  (formerly `eligible_games`/`game_options`, kept for compatibility).
- The daily board writes the challenge result and, for a normal game, a second
  result on the game's normal board. The platform owns that duality. Extra
  results declared by the game are evaluated for challenge attempts too, so a
  2048 daily challenge that reaches its goal can post its milestone time to the
  normal time board before the daily score result.
- A score game can be selected for a challenge. The platform uses the same
  result unit; score standings are higher-is-better. The current challenge UI
  must label score boards as scores, not times.
- A game does not get a custom challenge script when its rules are unusual. Add
  an option group or a result hook; do not branch on the game id in the
  scheduler.

## 8. Packs are optional

- A game may be Quick Play-only or pack-only. Omit `GameDefinition.packs`
  entirely when the game has no packs; if it offers packs, supply schemas and
  verification and declare the manifest `packs` capability/menu action. A new
  runtime game does not declare separate browser pack presentation.
- Packs are shipped with the app as built-in snapshots. There is no authoring
  UI or API; do not add one. Supply schema-compatible pack data, verify every
  snapshot, and give every level a stable id and revision. Do not reuse the
  Quick Play level id for a packed level. Level ids are global to one game; do
  not reuse another game's id.
- Pack artwork, themes, and chapter rules are part of the built-in pack data.
  Use them; do not create a parallel content model.
- A beta built-in pack inside a stable game is declared in the manifest's
  `betaPacks`. The declaration hides the pack's listing and route while **Show
  beta games** is off; it does not mark the whole game beta, change held pack
  levels or rewrite existing pack saves. Painted Aviary in Nonograms is the
  example.

## 9. Presentation and theme

- The manifest's `theme.palette` supplies concrete light and dark colours to
  platform-owned surfaces (the gameplay top bar, pause presentation and dialogs).
  It may not reference custom properties that exist only in game CSS. The game
  runtime CSS supplies its own internal custom properties, including a
  reader-mode fallback, inside the isolated runtime document. The theme class
  must be unique across the registry and may not contain selectors for
  platform-owned elements; see
  [presentation ownership](game-contract.md#presentation-ownership).
- Game CSS may style only elements the game renders. It may use platform
  ancestors or state attributes as context (for example `.app.reader`), but it
  must not style platform-owned elements, shared chrome, or platform layout.
  A game never supplies the Library card, game menu, result sheet, leaderboard
  or Challenge chrome; it supplies content and artwork for the platform to
  render.
- When the `readerMode` capability is declared, the game must remain usable in
  reader mode. Do not encode required information in color alone; use numbers,
  symbols, borders, or text. Reader mode also disables decorative motion. Shared
  chrome must follow the same rule: rank medals, current-player badges, and score
  chips become plain ink in reader mode rather than keeping their accent colors.
- Support reduced motion. Slide, merge, and pop animations are welcome, but
  must have a no-motion fallback.
- The play surface must fit the viewport from phone portrait through ultrawide
  desktop, with no page scrolling. If a game genuinely needs scrolling, say why
  in the game design doc.
- Support keyboard and touch where the input metadata says so. Keep focus
  visible, announce state changes to assistive technology, and avoid
  color-only feedback.
- Platform-owned user-visible strings go in `apps/web/src/messages.ts` with
  English and Dutch entries. Platform-owned means text Aviarium authors for its
  own components and standard vocabulary (for example Pause, Back, Hints,
  Difficulty, Time and Score). Game-owned strings go in the game's locale
  resources beside the manifest; this includes the game title and description,
  guide, option and board labels, pack titles, presentation labels and
  validation error messages. A platform component that renders game content
  keeps its own chrome platform-owned but does not take ownership of the game's
  content. Do not duplicate platform labels in a game dictionary.
- Declare game-specific third-party dependencies in
  `packages/<game>/package.json`, not the platform root. Shared host and
  framework dependencies remain platform-owned. The Docker build copies every
  workspace manifest, so do not add a game-specific line to the Dockerfile.
- Level ids are global across games. The same game may reuse an id for new
  revisions, but no other game may use it. Prefix generated ids with the game id;
  pack ids are globally unique. The database records the owner and rejects a
  second game's claim at any revision.
- A label in a `GameDefinition` is a localization key. A game-specific label
  must exist in the game's locale resources; standard platform labels resolve
  from the platform dictionary. The browser resolves with the game scope, so a
  game update changes its labels without platform translation edits.
- A `GameRuleError` code that is already in the platform `apiMessages` catalog is
  a shared platform rule (pack validation, challenge generation and similar).
  Any other code is game-owned: put its English message, keyed by the code, in
  the game's locale resources and add translations where needed. The server
  returns `game`, `code`, `values` and an English fallback; the browser resolves
  the game dictionary. An unknown code in the validation envelope falls back to
  a generic platform message, not a 500.
- Shared surfaces use static manifest artwork (`cardArt`, `appIcon`,
  `continueArt`, `wideArt`). A game does not supply a live preview component,
  preview-generation helper, card markup, CSS or its own card background. The
  player-facing Library card is rendered by Aviarium from the manifest artwork
  and metadata.
- Built-in pack covers and chapter art are game-owned too. Store them under
  `packages/<game>/pack-art/`, reference those repository paths from the
  built-in pack's `coverFile`/`chapterCoverFiles`, and let
  `npm run cartridges:build` copy them to `dist/pack-art/` for server seeding.
  Do not add them to `apps/web/public` or `apps/web/src/art/`.
- Library cards share one image field height. Artwork must fit that field
  instead of making its card taller. The Play action is pinned to the
  bottom-right and sits on the card's lowest row. Aviarium owns the field
  height, background, body and actions. The card body shows no game tags or
  e-reader badge; a beta game keeps its Beta badge on the artwork and icon.

## 10. Offline and sync

- The service worker installs a game when it is opened. For the cartridge path,
  declare the runtime entry and resources in the manifest and run
  `npm run cartridges:build`; the build emits a self-contained package and the
  service worker caches its versioned generation. The runtime document does not
  require the service worker to control it. When an older download cache for a
  game exists, the service worker migrates it to the packaged generation on an
  online check; the new package is stored first and the old cache removed only
  after success, with saves kept separately. A game does not add its own
  offline cleanup code to its runtime.
- Offline play uses the same save schema and the same generator. Do not add a
  second offline-only state model.
- A completion may sync later. The server verifies it with the same rules. If a
  result arrives after a challenge closes, the platform saves it but does not
  post it.
- Removing a download preserves saves. A game must not depend on a cached
  asset for save decoding.

## 11. Verification checklist

- **Check ownership before running the normal checks.** Game-owned strings are in
  the game dictionaries, platform component text is in `apps/web/src/messages.ts`,
  and every artwork/resource/pack-art path is inside `packages/<game>/`. A game
  name must not appear in platform-authored copy. Game-specific dependencies
  live in the game package's `package.json`, and the Dockerfile must not name a
  game package.
- **Check level identity.** Built-in levels and generated ids are globally unique
  across games. The same game may reuse an id across revisions; another game may
  not.
- **Check errors.** Any game-authored `GameRuleError` code not in the platform
  `apiMessages` catalog has an English entry keyed by the code in the game's
  locale files. The server envelope carries `game` and the browser resolves the
  message. Do not add platform translations for game-specific codes.
- **Check labels.** Game-specific option, board and pack labels resolve through
  the game dictionary; platform labels such as Hints, Difficulty and Time stay
  platform-owned. Do not duplicate platform labels in game locales.

### Required for every new game

- unit tests for the game's save/rules contract and legal state transitions,
  server rejection of invalid/forged saves, elapsed active time stop/resume
  semantics, generic ended/resumable behavior, and the pack schema/`verify`/
  `materialize` interface only when the game offers packs;
- a registry/contract test proving the server adapter, generated manifest and
  web registry see the game, and that challenge eligibility is exactly the
  `generation` + `leaderboard` capability combination;
- a contract smoke test through real HTTP paths for save/restore and completion
  that the game supports. Verify the top bar, pause/resume, test completion and
  shared controls; check that test completion is absent in production;
- a browser check for the declared input modes, viewport fit, reload/resume,
  completion/result presentation, Pause/Resume, offline close/reopen and queued
  sync. Verify the How to Play menu action and written guide page, including
  offline and without starting the runtime, for every game. Declare the reader
  check only when `readerMode` is supported; add guide-demo interaction checks
  only when demos are declared; add the leaderboard link/new-best checks only
  when `leaderboards` is supported;
- protocol/package/isolation coverage for the runtime path: the entry is
  packaged and verified, host mode/command restrictions hold, declared resources
  and workers stay confined, and the runtime has no platform DOM, storage, cookie
  or general network access;
- `npm run typecheck`, `npm test`, `npm run build`, `npm run cartridges:check`,
  `npm run architecture:check` and the browser suite;
- a changelog fragment under `changelog.d/` for the user-visible game, the game
  design document in `docs/games/`, and any durable platform change recorded in
  `docs/architecture.md` or this document.

### Additional checks for enabled capabilities

Run the applicable checks only when the capability is declared; a game without
the capability does not need the feature or its checks. Written How to Play
content and its menu action are required for every game. The detailed suites are
in [verification](testing.md).

- **Generation / Quick Play / seed review** — generation determinism, start
  board, seed reproduction, server rejection and worker/offline preparation;
  Quick Play and seed-review handoff; rated seed-pool list/draw/report when
  `rate` is declared.
- **Leaderboards** — result interpretation, board grouping, direction, cooldown,
  posting, annotations and the result-sheet comparison; new best, leaderboard
  links and the primary-board previous-best input with offline cache behavior.
- **Daily Challenges** — requires leaderboards plus generation; admin option
  groups, challenge slots/attempts, active-time results and replay.
- **Packs** — only for games that declare packs: pack schema/verification,
  built-in snapshots, pack catalog/trail, progression and offline playback.
- **Interactive guide demos** — demo components, runtime demo mappings, the
  `guide-demo` mode, reset/feedback and isolation. Written guide content and the
  menu action are mandatory checks for every game, not capability-dependent.
- **Share / Play Seed** — seed-code round trip, receiver setting capture,
  sender-option ignoring, raw-code intake, bounded preparation/failure/Retry,
  and no attempt before Start.
- **Strategic hints** — platform hint panel protocol v3 (`hint` snapshots with
  `playAreaTop`, staged/cooldown invariants, `hintAction` handling and dedupe,
  authoritative game-returned state, no per-tick traffic), shared trigger
  behavior, the host panel over the top bar and header (geometry, inert covered
  chrome, focus/Escape, pause/resume, 200% text, reader/reduced motion, board
  and control stability), cooldown, highlighting and persisted unresolved hint
  state. Runtimes must not render or style a panel. Hint accounting and
  cooldown policy remain game-owned; a game may count per requested hint while
  still using the platform panel. `next-step` hints retain a game-owned simpler
  flow. Do not add hints to a game without them.
- **Beta content and conditional Quick Play** — for the approved extensions
  only: beta choices/packs hidden while **Show beta games** is off, stale beta
  selections resolved, hidden choices not persisted, conditional fields hidden
  and omitted from generation, a single-offerable-choice multi-choice field
  hidden, and defaults valid with beta on and off. Do not mark a stable game
  beta to gate partial content.
- **Reset** — platform confirmation, same-attempt semantics, elapsed-time and
  hint-accounting preservation, and disabled state where applicable.
- **Milestones** — runtime milestone celebration without a result sheet or
  completion.
- **Personal settings** — Game settings persistence, capture into new attempts,
  reuse of existing captured settings and pack/Challenge overrides.
- **Reader mode and reduced motion** — reader presentation when `readerMode` is
  declared and the no-motion fallback for all games.
- **Presentation facts** — data-only validation and rendering on declared shared
  surfaces, with historical fallback.

## 12. The short version

If you remember one rule, remember this: **the game supplies a pure, versioned
description of play and its isolated runtime content; the platform supplies
everything around it, including the result sheet.** A score is just another
result unit. A game over is an ended attempt; a win or manual finish may also be completed. A daily challenge is just
another caller of the same generator. A new screen is not a reason to add a
game-id branch, and a custom result screen is not supported. Every game uses
the packaged cartridge runtime.
