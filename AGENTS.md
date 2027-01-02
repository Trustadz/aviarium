# Aviarium repository instructions

These instructions apply to Aviarium. Follow the user's current request when
it specifies a narrower scope or a different workflow.

## Start here

- Read the optional, untracked `AGENTS.local.md` before starting work. In a
  linked worktree, check its root first, then fall back to the primary
  checkout listed first by `git worktree list --porcelain`. Repeat this
  lookup after creating or switching to a worktree.
- Use the [development workflow](docs/development.md) for local setup, parallel
  work, and local approval before GitHub handoff. It uses the checkout, Git,
  and GitHub CLI.
- Read the [architecture](docs/architecture.md) for code entry points, shipped
  product choices, and compatibility rules. Use [verification](docs/testing.md)
  to select checks and [deployment](docs/deployment.md) for runtime operations.
- When adding a game, follow the [new-game requirements](docs/new-game-rules.md),
  [the cartridge contract](docs/cartridge-contract.md), [the game contract](docs/game-contract.md)
  and the [interactive How to play instructions](docs/interactive-game-guides.md).
- Use the target branch and the assigned work as the source of scope. Record
  lasting decisions in the relevant repository doc and change-specific decisions
  in the PR so another contributor can continue from the branch and PR.

## Cartridge architecture

- Aviarium is a platform hosting isolated cartridges. A game supplies a
  data-only `packages/<game>/cartridge.manifest.json`, a shared
  `GameDefinition` registered through the server adapter map, and a
  self-contained runtime entry under `packages/<game>/runtime/`. Aviarium owns
  discovery, presentation, saves, sync, leaderboards, Challenges, packs,
  the gameplay shell, Pause/Resume and the result sheet.
- The generated registry is `packages/cartridge-sdk/src/generated.ts`; after all
  required files, assets and server adapter registration exist, run
  `npm run cartridges:generate`. Never hand-edit generated files.
- The approved runtime path is mandatory. Do not add a browser game component,
  browser adapter map, executable browser presentation registry, live preview,
  platform game CSS, per-game top bar or game-specific route. Game
  logic and browser runtime code stay in the game package. The executable
  `GameDefinition` and server adapter registration are contract inputs, not
  legacy. A new game must not require a generic platform implementation
  change; add a contract hook or ask first if the contract is insufficient.
- Game metadata, artwork, theme tokens, capabilities, options, menu actions,
  guide content and localization for shared surfaces come from the manifest.
  Manifest schema version is 3. Game metadata and guide content are game-owned
  resources; standard controls, navigation and formatting vocabulary are
  platform-owned. Do not duplicate platform strings in game resources.
- Store all game-owned artwork and runtime resources inside the game package;
  platform artwork is Aviarium-only. Built-in pack covers and chapter art belong
  in `packages/<game>/pack-art/`, never `apps/web/public` or `apps/web/src/art/`.
  A platform component may render game art
  without owning it. Platform components own the text Aviarium authors for
  them (Pause, Back, settings, shared standard vocabulary); game-authored
  titles, labels, guide, pack text and error messages stay in the game
  dictionaries. Do not duplicate platform strings in game resources or put game
  content into platform copy. Declare game-specific third-party dependencies in
  the game package's `package.json`, not the platform root. The Dockerfile copies
  every workspace manifest; do not add a game-specific Dockerfile line.
- Level ids are global across games. Prefix new generated ids with the game id;
  different revisions may reuse an id within the same game, but another game may
  not claim it. The database migration-enforced ownership registry is the final
  guard.
- A `GameRuleError` code not present in the platform `apiMessages` catalog is
  game-owned. Its English message, keyed by the code, must be in the game's
  locale resources; the server returns `game`, `code`, `values` and an English
  fallback, and the browser resolves the game dictionary. Codes already in
  `apiMessages` are shared platform rules and keep platform translations. Game
  names and credits must not appear in platform-authored copy.
- Every game must provide structured, localized How to Play content and a
  `how-to-play` menu action. Written instructions render from manifest and
  locale data, including offline, without starting the runtime. Aviarium owns
  the guide page. Interactive demonstrations are optional: only a game that
  declares demos needs demo components/mappings, the `guide-demo` runtime mode
  and a demo implementation. The manifest's `guide` capability flag must be
  true.
- Quick Play generation options may declare the approved optional data-only
  extensions: per-choice and field-level `requires` dependencies, per-choice
  `beta` and manifest `betaPacks`. No expressions, conditions, separate
  condition system or rules engine. Referenced fields/values must exist,
  dependencies must be acyclic, every choice must be offerable and defaults must
  be satisfiable with beta on and off; validation fails closed otherwise. The
  platform filters offered choices and fields, hides a field with no offerable
  choice or a multi-choice field filtered to one offerable choice, omits
  inactive/hidden fields from generation input, and resolves stale selections
  to the nearest valid lower choice or default; hidden choices are not
  persisted. Beta declarations use the existing **Show beta games** preference,
  hide beta choices and beta packs when it is off, and do not change a new
  game's beta/stable status, saves, seed codes, historical results or
  leaderboard visibility. Games and the runtime/server remain authoritative.
  Do not add game-id filters.
- An optional manifest `testOnly: true` declares a game that exists only on
  deployments running `TEST_ENVIRONMENT=true`. Production faces must not list
  it, register its server definitions, or expose its routes or APIs. The
  permanent reference implementation is **Tap Three**
  (`packages/game-tap-three`): a minimal mandatory-only game where the player
  taps a button three times. Use it as the starting point for new games. It
  proves that a compliant game needs no generic platform implementation
  change beyond registration, manifest and runtime files.
- The platform must remain runnable with an empty game registry. Removing a
  game is an unregistration: leave its existing saves, completions,
  leaderboard results and Challenge references in place. The Library, Continue
  row and current leaderboard catalog must not offer absent games, while
  retained game-specific history may remain visible but not playable. A later
  registration of the same id may reuse compatible retained data. Do not add
  cascading deletion or require at least one game. Automated checks cover the
  empty, removed/re-registered and game-to-game boundary cases.
- Shared platform modules and shared SDK packages must not import a game
  package or another game. Do not add a game-id branch to generic platform
  infrastructure. `apps/server/src/cartridge-adapters.ts` is the single explicit
  game registration; `packages/cartridge-sdk/src/architecture-config.ts` derives
  game packages, runtime directories, owned styles and adapter permissions from
  the manifests, with only a named compatibility exception for the retained
  Nonograms data migration. The boundary test resolves workspace packages,
  aliases, `require`, dynamic imports and transitive routes, and rejects game
  runtimes importing platform code, framework imports in game logic, and game
  CSS reaching the platform document.
- Shared strategic hint presentation is owned by Aviarium: the platform renders
  and positions the panel from the player shell (`PlatformHintPanel.tsx` and
  `platform-hint.css`). Games own solving logic, hint identity, stage content,
  board highlighting, validation, stage counts, cooldown policy/accounting and
  hint-state persistence, and keep the game-placed `StrategicHintTrigger` from
  `packages/cartridge-design-system`. The trigger is the only shared
  design-system hint component. The panel is one compact container: inline
  bold technique title followed by a dash and explanation, dedicated close,
  bottom previous/next arrows and centred dots. Arrows have no separate
  backgrounds or borders and hidden arrows do not shift layout. Swipes,
  previous and keyboard left/right revisit revealed stages only; forward is the
  only progression action. Keep the circular cooldown ring, no numeric
  countdown, subtle motion, reduced-motion/reader behavior and an accessible
  panel that never moves, resizes or covers the board. Hints never include an
  apply/solve action; the player makes the move. While a hint is open, player
  moves never close, replace or change it, and pressing Hint only highlights
  it. Close/Escape dismisses without evaluating, charging or correctness
  feedback. The next Hint press evaluates the stored deduction against the
  current board: still relevant reopens it at the previous stage for free;
  fully applied or no longer relevant clears it and requests a new hint within
  any remaining cooldown. Reset and completion clear the hint. Games persist
  the hint identity, viewed/revealed stages, open/dismissed state, usage and
  remaining cooldown in their own attempt save. Restore preserves that state
  and evaluates it only at the next Hint press; historical saves without hint
  state restore none. Conflict/no-hint messages are ephemeral and are never
  persisted or cooled down. Nonograms keeps one `hintsUsed` per newly requested
  hint, an eight-second cooldown per newly revealed stage, per-stage resets,
  and a pause-aware persisted cooldown. Zip keeps its game-owned next-step hint
  and pause-aware seven-second cooldown. Do not add a universal hint engine,
  generic overlay framework or game-id branches.
- The platform hint panel uses the typed, versioned, data-only runtime protocol
  v3. Runtime→host `hint` snapshots carry localized content, `playAreaTop`,
  staged progression, cooldown snapshot and glow/shake keys; host→runtime
  `hintAction` carries only close/previous/next/reveal intents. The game remains
  authoritative and answers every action with updated state. Do not send
  per-tick cooldown messages. Strict schemas and the message guard bind identity,
  sequence and mode. The host supports runtime contract/protocol versions
  [2, 3]: cached contract-2 packages keep their embedded panel and speak
  protocol 2; new packages use contract 3 / protocol 3 and declare supported
  versions [3]. Package format stays 1. Do not add a second browser execution
  architecture.
- Completed games keep their gameplay controls rendered in place and inactive,
  with real disabled semantics; they do not remove the control region or switch
  the board layout. The design system owns inactive styling. The platform owns
  the result sheet and completion lifecycle and must not inspect or manipulate
  cartridge DOM.
- Share and Reset use the platform's shared modal infrastructure. The modal
  provides a full-viewport top-layer backdrop, background inertness, focus
  containment, Escape/cancel handling and focus restoration. Do not build these
  inside a cartridge.
- Game-menu decorative title/mascot artwork may visually overlap Back but must
  not intercept pointer/touch interaction. Fix shared menu layout, not per-game
  z-index workarounds.
- Personal gameplay settings use the manifest's data-only `options.playOptions`.
  Aviarium owns the per-game **Game settings** surface, persistence in the
  platform-owned `gameSettings` namespace (legacy flat keys remain a fallback),
  capture into new attempts and receiver resolution for Play Seed. Existing
  attempts keep their captured settings; pack/Challenge rules still override.
  Games declare settings; platform infrastructure must not contain game-id
  branches. Do not invent settings when a manifest declares none.
- Play Seed is a platform-owned intake screen. It debounces a raw seed code,
  has the cartridge interpret and validate it, shows only cartridge-supplied
  puzzle information, and offers Start only after preparation. There is no
  board/option editor or gameplay preference UI; sender options are ignored and
  the receiver's settings are captured when the attempt starts. Repeated input
  must prepare again. Preparation failures are bounded, explain themselves and
  offer Retry; no attempt exists before Start. Failed or cancelled preparation
  must never overwrite a newer request.
- Isolated guide examples, when declared, are auto-sized by the platform host:
  the guide runtime document grows with its content and the host sets the iframe
  height. Example wrappers must not impose a fixed height, clip or create a
  nested scroll; the main guide page scrolls normally. This is platform-host
  layout, not a game-facing protocol addition.
- Game-menu actions use the shared `GameMenuActionIcon` vocabulary. Game
  settings is platform-owned and is not a manifest action. Decorative artwork
  may overlap Back visually but must not intercept its hit area.
- Runtime gameplay pages use the shared design-system `GameplayHeader` and
  `cds-gameplay-page` shell. The game name is the primary heading, context is
  the secondary line, and timer/score/previous-best values stay local (no
  per-tick runtime messages). Use shared primary/secondary/toggle button variants and consistent
  terminology such as Undo; do not fork shared control styling or add game-id
  exceptions. Games retain control selection, arrangement, sizing and
  mechanics. Do not add statistics cards or redundant progress indicators by
  default.
- **Contract governance.** The platform–game contract covers the manifest
  schema, runtime protocol, presentation contract and executable game contract.
  Every addition, removal or semantic change requires explicit product-owner
  approval before implementation, including optional and backwards-compatible
  extensions. Approval of a new game or a PR does not implicitly authorize a
  contract change. Present each proposed change
  separately and explain the requirement that cannot be met, why the existing
  contract is insufficient, the proposed change, its impact on existing games
  and backwards compatibility, and whether a simpler alternative exists. Do not
  bypass the contract with game-specific exceptions or undocumented behaviour.
  Implementation changes that preserve the existing contract do not require
  separate contract approval. Contract changes are exceptional, not a routine
  part of game development.
- Presentation facts are data-only, versioned, language-independent tokens.
  They never replace gameplay state, server validation or leaderboard
  eligibility. Persist them separately from game-owned save data.
- Personal bests come from the game's primary leaderboard board. The platform
  supplies the viewer's active best as `personalBest` during runtime init and
  caches the last fetched value for offline starts; do not add separate
  personal-best scoring, board classification or storage, and do not derive it
  from game save fields. The game owns comparison direction and celebration.
  Local-play profiles, daily challenges and replays receive no previous-best
  input.
- Attempt lifecycle is generic: games set `completed` for a completion and may
  set `ended` and `resumable`; the platform defaults from those fields. Do not
  inspect game-owned fields such as remaining lives or score to decide whether
  an attempt is over or resumable.
- Pack functionality is optional. A game without packs omits the manifest
  capability, Packs menu action and `GameDefinition.packs`; do not require or
  add empty pack schemas, verification or materialization.
- Library favourites are platform-owned through the `favoriteGames` preference.
  Games do not declare favourite keys or own favourite behavior. Legacy
  favourite-key migration is an explicit platform compatibility module.
- Back navigation waits for the final runtime checkpoint and local persistence,
  never for network synchronization. Meaningful progress must be saved locally
  before navigation completes.
- Test and production remain separately configured deployments.
  `TEST_ENVIRONMENT` is the single test authority; do not add a second flag or a
  parallel release status. Beta graduation is the game-scoped
  `graduate_game_to_stable(game_id, minimum_cartridge_version)` operation: it
  wipes that game's saves, completions, Challenge attempts, leaderboard rows
  (including Challenge standings) and sync receipts, keeps published levels and
  other non-progress history, and records the stable cartridge-version
  boundary. Subsequent progress and leaderboard writes accept only cartridges
  at or above that version and completions at or after graduation; older cached
  beta cartridges and offline beta progress cannot restore saves, completions or
  standings. Bump the game's manifest `packageVersion` when it graduates.
  Graduation requires an explicit operator or migration call; changing a game's
  beta flag, API request or background task must never trigger it implicitly.
- Current games: Sudoku, Nonograms, 2048, Zip, Minesweeper, Sokoban and the
  test-only Tap Three reference. Keep each game's declared optional capabilities
  accurate; do not add hints, packs, seed controls or settings merely to make
  games look alike. Run `npm run cartridges:check`, `npm run architecture:check`,
  typecheck, tests and build. Browser checks and the architecture checks must
  keep passing; do not weaken or bypass them.

## Beta games

- Beta games do not need backwards compatibility. While a game is marked
  `beta: true`, breaking changes to seeds, saves, levels, generator versions,
  or rules are allowed. Do not add compatibility shims for beta content unless
  the user explicitly asks for them.
- Beta content inside a stable game is declared data only in the manifest:
  `beta: true` on a Quick Play choice and `betaPacks` for built-in beta packs.
  It uses the existing **Show beta games** preference; do not mark the whole
  game beta, do not add a game-id branch, and do not change a game's
  beta/stable status as part of ordinary work. The declaration controls what the
  platform offers and lists, not existing saves, shared seed codes, historical
  results or leaderboard visibility. Nonograms' Color choice and Painted Aviary
  pack are the current example; Classic remains available and Nonograms stays
  stable.
- When a game graduates, follow the release procedure in
  [development](docs/development.md#beta-graduation). Graduation is not a
  contract change by itself.

## User-facing copy

- Do not add explanatory prose about difficulty, scoring, or other
  behind-the-scenes logic unless the user explicitly asks for that text. Keep
  Quick Play cards to controls and actions; use How to play only for requested
  instructions.
- Never add a default, idle, or unsolicited in-play textual feedback line.
  Do not add textual feedback of any kind unless the user explicitly asks for
  it. Communicate gameplay through the board, controls, animation, sound, and
  result screens instead.

## Branch, test, and review

- Use a dedicated branch under `agent/` for each distinct change. Keep
  unrelated work on its own branch or in its own checkout. Preserve existing
  working files and stage only the intended paths.
- For a user-visible change, add one new fragment under `changelog.d/`; do not
  edit `CHANGELOG.md`. Follow [the fragment contract](changelog.d/README.md) and
  run `npm run changelog:check`. Chores, tests, refactors, and the post-release
  fold PR use the `changelog-not-required` label instead.
- Before requesting local approval, run `npm run typecheck`, `npm test`, and
  `npm run build`. Run `npm run test:browser` against disposable PostgreSQL
  for changes that affect the application, migrations, or release workflow.
  Share the check results and point the user to the local diff.
- Ask for explicit approval of the local changes before pushing the branch or
  opening or updating a PR. Wait for approval. If the user asks for revisions,
  run the affected checks and request approval of the revised local changes.
- After approval, push the reviewed changes and open or update a draft PR
  against `main`. Include the verification results and reproduction steps, not
  the preview URL. GitHub checks run for both draft and ready PRs.
- Let the user test and approve before merging. A request to review or test
  does not authorize merging or publishing. A request to publish the change
  authorizes merging its passing PR and running the release workflow.
- Describe the final branch, not the session. Commit messages, PR titles/bodies
  and implementation records state what the branch changes relative to `main`.
  Do not narrate drafts, self-corrections, reverts, review iterations or
  “feedback” passes.

## Release

- **Verify** runs automatically on PRs and pushes to `main`. Shipping uses the
  separate, manual **Publish container** workflow on `main`, which reruns
  verification. Trigger publishing only when the user authorizes it. The
  owner can start it directly in GitHub Actions. Publishing calculates the
  next version from the latest stable Git tag using the selected patch, minor,
  or major increment and sets that version in the Docker build.
- Use `enhancement` or `feature` for PRs that add features and `bug` or `fix`
  for PRs that fix bugs so the generated release notes group them correctly.
- Release notes combine curated `## Unreleased` content, `changelog.d/`
  fragments added since the previous tag, and GitHub's generated pull-request
  list. After publishing, open the small post-release fold PR with
  `npm run changelog:release -- X.Y.Z` and apply `changelog-not-required`; do
  not leave fragments for the next release to publish again.
- After publishing, verify that the version and `latest` image tags match and
  that a GitHub Release exists for the version. See [release instructions](README.md#publish-a-release).
