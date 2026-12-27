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
- When adding a game, follow the [new-game requirements](docs/new-game-rules.md)
  and the [interactive How to play instructions](docs/interactive-game-guides.md).
- Use the target branch and the assigned work as the source of scope. Record
  lasting decisions in the relevant repository doc and change-specific decisions
  in the PR so another contributor can continue from the branch and PR.

## Cartridge architecture

- Read [the migration specification](docs/cartridge-architecture.md) and the
  provisional [cartridge contract](docs/cartridge-contract.md) before changing
  game registration, shared surfaces, manifests or the runtime host. The
  current implementation baseline is the
  [Phase 7 report](docs/cartridge-phase-7-report.md) and
  [verification](docs/cartridge-phase-7-verification.md): Phase 7 (Zip) was
  approved by the product owner and merged into `main` through PR #115 on
  2026-12-27. Phase 8 (Minesweeper) is implemented locally on branch
  `agent/cartridge-phase8` and awaits product-owner preview, review and
  approval; its records are the [Phase 8 report](docs/cartridge-phase-8-report.md)
  and [verification](docs/cartridge-phase-8-verification.md). The platform-owned
  strategic hint panel was approved and merged into `main` through PR #113.
  Phases 2, 3, 4, 5 and 6 were approved and merged earlier (Phase 4 through PR
  #108, Phase 5 through PR #110 and Phase 6 through PR #111); the
  [Phase 5 report](docs/cartridge-phase-5-report.md),
  [Phase 6 report](docs/cartridge-phase-6-report.md),
  [platform hint report](docs/platform-hint-panel.md), the historical
  [Phase 1 baseline](docs/cartridge-baseline.md) and the phase-by-phase deferred
  work record in
  [cartridge-deferred-work.md](docs/cartridge-deferred-work.md) remain the
  migration record. The current runtime baseline has Sokoban, Sudoku, Nonograms,
  2048, Zip and Minesweeper as packaged runtime games; no game uses the
  temporary legacy browser adapters, which remain scheduled for Phase 9
  removal.
- The approved runtime path is mandatory for new games. Do not add a new game to
  the legacy browser maps or copy those mechanisms. The executable
  `GameDefinition` and server adapters are not legacy: they remain required
  server/shared contract inputs. The deprecated part is executable browser
  presentation and the transitional browser integration itself. The interface
  exception list and legacy bridges are scheduled for removal in the later
  migration phases. Register a new runtime game's `GameDefinition` through the
  server adapter map and its manifest/runtime as described in
  [the new-game rules](docs/new-game-rules.md).
- Game metadata, artwork, theme tokens, capabilities, options, menu actions,
  guide content and localization for shared surfaces come from data-only
  `packages/<game>/cartridge.manifest.json` files. The generated registry is
  `packages/cartridge-sdk/src/generated.ts`; after all required files, assets and
  server adapter registration exist, run `npm run cartridges:generate`. Never
  hand-edit the generated file.
- Every game must provide structured, localized How to Play content and a
  `how-to-play` menu action. Written instructions render from manifest and locale
  data, including offline, without starting the runtime. Aviarium owns the guide
  page, navigation, layout, styling and presentation. Interactive demonstrations
  are optional: only a game that declares demos needs game-owned demo components
  and mappings, the `guide-demo` runtime mode and a demo implementation; a game
  without demos must not require those. The manifest's `guide` capability flag
  must be true. The mandatory How to Play change was approved by the product
  owner on 2026-12-23 and uses manifest schema version 2. At that approval the
  runtime contract was version 2 and the package format 1; the current runtime
  contract is version 3 (see the hint panel section below), while the package
  format remains 1 and cached contract-2 packages remain compatible.
- Quick Play generation options may declare optional, data-only dependencies
  and beta content: per-choice `requires` (approved 2026-12-22) and, since the
  owner's 2026-12-23 approval limited exclusively to these two extensions,
  field-level `requires` for conditional visibility plus per-choice `beta` and
  manifest `betaPacks` for beta content within a stable game. No expressions,
  conditions, separate condition system or rules engine. Referenced
  fields/values must exist, dependencies must be acyclic, every choice must be
  offerable and the defaults must be satisfiable with beta on and off;
  validation fails closed otherwise. The platform filters offered choices and
  fields, hides a field with no offerable choice or a multi-choice field
  filtered to one offerable choice, omits inactive/hidden fields from generation
  input, and resolves stale/invalid selections to the nearest valid lower choice
  or default; hidden choices are not persisted. Beta declarations use the
  existing **Show beta games** preference, hide beta choices and beta packs when
  it is off, and do not change a game's beta/stable status or existing saves,
  seed codes, historical results or leaderboard visibility. Games and the
  runtime/server remain authoritative. Do not add game-id filters. The decision
  records are
  [the Quick Play dependency record](docs/cartridge-contract-proposal-quick-play-dependencies.md)
  and
  [the beta and conditional Quick Play record](docs/cartridge-contract-proposal-beta-and-conditional-quick-play.md).
  Existing fields without these declarations remain unrestricted and unchanged.
- Keep game implementation behind the declared adapters. Shared platform
  modules and the shared SDK packages must not import a game package or another
  game. Do not add a game-id branch to generic platform infrastructure. The
  boundary list in `packages/cartridge-sdk/src/architecture-config.ts` is a
  shrinking legacy exception, not a place to add new bridges without review.
  A new game must not add a legacy `WebGame`/`Player` adapter, executable browser
  preview, or legacy guide-demo, seed or offline bridge, or an entry in
  `apps/web/src/cartridge-definitions.ts` or `apps/web/game-assets.ts`;
  the legacy browser maps are now empty; the remaining temporary entries and
  bridges are scheduled for Phase 9 removal. A runtime guide uses required
  manifest content; its runtime demo map and `guide-demo`
  mode exist only when the game declares interactive demonstrations.
- Strategic hint presentation is owned by Aviarium. The platform renders and
  positions the panel from the player shell (`apps/web/src/PlatformHintPanel.tsx`
  and `platform-hint.css`, mounted by `CartridgePlayer`); it is not rendered or
  styled by cartridges. Games own solving logic, hint identity, stage content,
  board highlighting, validation, stage counts, configured cooldown
  durations/policy/enforcement, accounting and hint-state persistence, and keep
  placement/rendering of the existing `StrategicHintTrigger` from
  `packages/cartridge-design-system`. The trigger is the only shared
  design-system hint component; do not reintroduce a cartridge-side
  `StrategicHintPanel` or panel CSS. The panel is one compact container: the
  technique title is inline in bold followed by a dash and the normal-weight
  explanation; the dedicated close control sits in the upper-right corner;
  bottom previous/next arrows flank centred progression dots. The panel has no
  lightbulb icon. Navigation arrows have no separate backgrounds or borders; an
  arrow with no corresponding stage is hidden without shifting the dots/slots.
  Simple swipes, previous and keyboard left/right revisit revealed stages only;
  forward is the only progression action. Keep the circular cooldown ring, no
  numeric countdown, subtle stage motion, and accessible/reduced-motion/reader
  behavior. Do not reintroduce carousel cards, neighbouring previews, padlocks,
  swipe resistance/bounce, nested cards, drag handles or an apply/solve action.
  The game-placed trigger keeps its active state while open: pressing Hint
  always glows the platform panel without shaking or advancing. Closed-panel
  cooldown fills the trigger without changing its dimensions; unresolved hints
  reopen during cooldown, while no unresolved hint gives short shake feedback
  and starts nothing.
- The platform panel overlays the gameplay top bar and the runtime header when
  open; covered top-bar controls and notices become inert/unavailable, and the
  runtime header stays inert, aria-hidden and visibility-hidden. The board and
  gameplay controls remain stationary and interactive beneath it. Aviarium
  calculates the panel slot from the game-reported `playAreaTop` (the top of
  playable content in the runtime viewport) and keeps an 8px gap above it; the
  panel never covers playable content. The panel scrolls internally when
  needed, keeps close/navigation reachable at 200% text and on short/landscape
  viewports, and never silently clips content or controls. The player shell
  hides the panel while paused or while Reset/Share/result overlays are active,
  remounting/focusing it on resume without closing the game-owned hint state.
  Escape from the platform panel or from gameplay focus dismisses only the hint;
  ordinary dismissal returns focus to the game's Hint trigger. Games with
  multi-tiered/phased strategic hints (Sudoku, Nonograms) keep the board and
  controls bottom-aligned on stacked/portrait and short landscape layouts so the
  playable content sits as low as reasonably possible; on wider desktop
  side-by-side layouts the board and controls float vertically centred, with the
  hint area above them. The host owns the device
  bottom safe-area inset; the runtime supplies only an 8px inner bottom gap, so
  the old double host/runtime bottom padding is removed. Hints never include an
  action button that applies the deduction or solves the cell; the player makes
  the move themselves. The former optional final action was removed by owner
  instruction on 2026-12-24. While a hint is open, player moves (correct,
  incorrect, unrelated, notes or undo/redo) must never close, replace or change
  it: preserve the original deduction, stage, revealed progression, content and
  highlights. Pressing Hint while it is open only highlights the existing
  panel. Moves never start or reset the cooldown; cooldowns are triggered only by
  requesting a hint or revealing new information. Close and Escape dismiss the
  panel without evaluating it, charging a hint or adding correctness feedback;
  a staged hint stays stored with its original deduction and progression. When
  the player next presses Hint, evaluate the previous deduction against the
  current board: if still relevant, including partially applied deductions,
  reopen it immediately at the previous stage without additional charges or a
  cooldown reset; if fully applied or no longer relevant, clear it and request a
  new hint, respecting any remaining cooldown (the new hint is requested only
  once the cooldown permits). Reset and puzzle completion (including Auto Solve)
  clear the hint. Validity and resolution stay game-owned; do not add a
  universal hint-resolution engine. A game persists the original hint identity,
  revealed/viewed stages, open/dismissed state, usage and remaining cooldown in
  its own attempt save; restore preserves that state regardless of later board
  changes and evaluates it only at the next Hint press. Restore no invented hint
  from historical saves without that state. Conflict/no-hint/unsolvable messages
  are not deductions: they are never persisted and start no usage or cooldown,
  but while open they are likewise not closed or changed by moves; closing
  discards them and the next Hint evaluates fresh.
- The platform hint panel uses the typed, versioned, data-only runtime protocol
  v3 (contract v3): runtime→host `hint` snapshots carry the localized
  title/body, `playAreaTop`, staged progression, cooldown snapshot and
  glow/shake keys; host→runtime `hintAction` carries only close/previous/next/
  reveal intents. The game remains authoritative over stage bounds, cooldown,
  accounting and saves and answers every action with updated hint state. Do not
  send per-tick cooldown messages; send snapshots on state/layout/pause
  changes, and let the platform animate the ring/label locally. Strict schemas
  and the message guard bind identity, sequence and mode (gameplay/review only);
  do not add fields to existing strict messages or bypass the protocol. The
  current host supports runtime contract/protocol versions [2, 3]: cached
  contract-2 packages keep their embedded panel and speak protocol 2, while new
  contract-3 packages use the platform panel and protocol 3 and declare
  supported versions [3]. Package format stays 1. Do not add a universal hint
  engine, a generic overlay framework, direct cross-boundary DOM access or
  game-id branches. Nonograms uses the platform panel while keeping its own
  hint policy: one `hintsUsed` per newly requested hint (not per revealed
  stage), an eight-second cooldown on each newly revealed stage, per-stage
  cooldown resets, and a pause-aware cooldown persisted with the hint state.
  Zip keeps its game-owned next-step hint and pause-aware seven-second cooldown
  in its Phase 7 runtime; it does not use the strategic panel.
- Completed games keep their gameplay controls rendered in place and inactive;
  the game disables its controls/board with real disabled semantics and does not
  remove the control region or switch the board layout. The shared design system
  owns the inactive visual treatment. The platform owns the result sheet and
  completion lifecycle; do not make it inspect or manipulate cartridge DOM.
- Share and Reset use the platform's shared modal infrastructure. The modal
  provides a full-viewport top-layer backdrop, background inertness, focus
  containment, Escape/cancel handling and focus restoration; the gameplay top
  bar, header, board and controls must not remain interactive behind it. Do not
  build these backdrops or focus rules inside a cartridge.
- Game-menu decorative title/mascot artwork may visually overlap Back, but must
  not intercept pointer or touch interaction. The shared menu layout gives the
  Back button priority for its complete hit area and preserves keyboard access;
  do not add game-specific positioning or z-index workarounds.
- Personal gameplay settings use the manifest's approved data-only
  `options.playOptions`. Aviarium owns the per-game **Game settings** surface,
  per-player/per-game persistence, capture into new attempts, and receiver
  resolution for Play Seed. Existing attempts keep the settings captured in
  their save; mandatory pack/Challenge rules still override them. Settings are
  stored in the platform-owned `gameSettings` preference namespace; legacy flat
  keys are read as a fallback. Games declare settings; platform infrastructure
  must not contain game-id branches. Do not invent settings for a game whose
  manifest declares none (Sokoban currently declares none).
- Play Seed is a platform-owned intake screen. It debounces a raw seed code,
  has the cartridge interpret and validate it, shows only cartridge-supplied
  puzzle information, and offers Start only after preparation. There is no
  board/option editor and no gameplay preference UI; sender options in a
  shared code are ignored and the receiving player's settings are captured
  when the attempt starts. Repeated input must prepare again (the old repeated
  Load-seed stall was fixed by removing that control and remounting
  preparation for each request). Preparation failures are bounded, explain
  themselves and offer Retry; no attempt exists before Start. Failed or
  cancelled preparation must never overwrite a newer request.
- Isolated guide examples, when a game declares interactive demonstrations, are
  auto-sized by the platform host: the guide
  runtime document grows with its content and the host sets the iframe height.
  Example wrappers must not impose a fixed height, clip or create a nested
  scroll; the main guide page scrolls normally. This is platform-host layout,
  not a game-facing protocol addition.
- Game-menu actions use the shared `GameMenuActionIcon` vocabulary. The Game
  settings destination is platform-owned and is not added to a game's manifest
  menu-action vocabulary. Decorative title/mascot artwork may overlap Back
  visually but must not intercept its complete hit area; fix this in shared
  menu layout/interaction code, not per game.
- Runtime gameplay pages use the shared design-system `GameplayHeader` and
  `cds-gameplay-page` shell. The header is rendered inside the runtime: the game
  name is the primary heading, context is the secondary line, and timer/score
  stay local (no per-tick runtime messages). Use the shared primary/secondary/
  toggle button variants and consistent terminology such as Undo; do not fork
  shared control styling or add game-id exceptions. Games retain control
  selection, arrangement, sizing and mechanics. Do not add dedicated statistics
  cards or redundant progress indicators by default.
- **Contract governance.** The platform–game contract covers the manifest
  schema, runtime protocol, presentation contract and executable game contract.
  Every addition, removal or semantic change requires explicit product-owner
  approval before implementation, including optional and backwards-compatible
  extensions. Approval of a game migration, a new game, a phase or a PR does
  not implicitly authorize a contract change. Present each proposed change
  separately and explain the requirement that cannot be met, why the existing
  contract is insufficient, the proposed change, its impact on existing games
  and backwards compatibility, and whether a simpler alternative exists. Do not
  bypass the contract with game-specific exceptions or undocumented behaviour.
  Implementation changes that preserve the existing contract do not require
  separate contract approval. Contract changes are exceptional, not a routine
  part of game development or migration.
- Do not move files or features past the current phase.
- Presentation facts are data-only, versioned, language-independent tokens.
  They never replace gameplay state, server validation or leaderboard
  eligibility. Persist them separately from game-owned save data.
- Test and production remain separately configured deployments. `TEST_ENVIRONMENT`
  is the single test authority; do not add a second flag or a parallel release
  status. Beta graduation remains a game-scoped leaderboard wipe that preserves
  unrelated saves, completions, published levels and other history.
- Run `npm run cartridges:check` with typecheck, tests and build. Phase-specific
  architecture checks and the browser suite must keep passing; do not weaken or
  bypass them. Phase 2 was approved on 2026-12-18 after the Android/iOS
  installed-PWA gate and merged into `main`. Phase 3 was approved and merged
  into `main`. Phase 4 was approved by the product owner on 2026-12-23 after
  confirming historical-save and shared-seed-code compatibility and was merged
  into `main` through PR #108. Phase 5 (Nonograms) was approved by the product
  owner and merged into `main` through PR #110 on 2026-12-26; it uses the two
  optional manifest extensions approved on 2026-12-23 (beta declarations and
  conditional Quick Play fields), recorded in
  [the decision record](docs/cartridge-contract-proposal-beta-and-conditional-quick-play.md).
  Phase 6 (2048) was approved by the product owner and merged into `main`
  through PR #111 on 2026-12-27; it adds no platform–game contract change.
  The platform-owned strategic hint panel architecture and its scoped runtime/
  presentation contract change were explicitly approved by the owner on
  2026-12-26 and are recorded in
  [the platform hint contract record](docs/cartridge-contract-proposal-platform-hint-panel.md);
  that change was merged into `main` through PR #113. Phase 7 (Zip) was
  approved and merged through PR #115 on 2026-12-27. Phase 8 (Minesweeper) was
  explicitly authorized on 2026-12-27 and is implemented locally on branch
  `agent/cartridge-phase8`; it awaits product-owner preview, review and
  approval. Do not start Phase 9 or any further phase without explicit owner
  authorization.

## Beta games

- Beta games do not need backwards compatibility. While a game is marked
  `beta: true`, breaking changes to seeds, saves, levels, generator versions,
  or rules are allowed. Do not add compatibility shims for beta content unless
  the user explicitly asks for them.
- Beta content inside a stable game is declared data only in the manifest:
  `beta: true` on a Quick Play choice and `betaPacks` for built-in beta packs
  (approved 2026-12-23, limited to those extensions and conditional Quick Play
  fields). It uses the existing **Show beta games** preference; do not mark the
  whole game beta, do not add a game-id branch, and do not change a game's
  beta/stable status as part of migration. The declaration controls what the
  platform offers and lists, not existing saves, shared seed codes, historical
  results or leaderboard visibility. Nonograms' Color choice and Painted Aviary
  pack are the current example; Classic remains available and Nonograms stays
  stable.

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

- **Verify** runs automatically on PRs and pushes to `main`. Shipping uses
  the separate, manual **Publish container** workflow on `main`, which reruns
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
