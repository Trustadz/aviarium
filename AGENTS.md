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
  [Phase 6 report](docs/cartridge-phase-6-report.md) and
  [verification](docs/cartridge-phase-6-verification.md): Phase 6 (2048) is
  implemented locally on branch `agent/cartridge-phase6` and is awaiting
  product-owner preview, review and approval — it is not pushed or merged, and
  Phase 7 has not started. Phase 2, Phase 3, Phase 4 and Phase 5 were approved
  by the product owner and merged into `main` (Phase 4 through PR #108 and
  Phase 5 through PR #110); the
  [Phase 5 report](docs/cartridge-phase-5-report.md) and
  [verification](docs/cartridge-phase-5-verification.md) remain the approved
  baseline, and the historical
  [Phase 1 baseline](docs/cartridge-baseline.md) and the phase-by-phase
  deferred work record in
  [cartridge-deferred-work.md](docs/cartridge-deferred-work.md) remain the
  migration record. The current runtime baseline has Sokoban, Sudoku,
  Nonograms and 2048 as packaged runtime games; Zip and Minesweeper still use
  temporary legacy browser `WebGame`/`Player` adapters and their legacy preview,
  guide-demo, seed and offline bridges until Phases 7–8.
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
  owner on 2026-12-23 and uses manifest schema version 2; runtime contract
  version 2 and package format 1 remain unchanged for cached-package
  compatibility.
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
  those are temporary entries for the two inherited unmigrated games (Zip and
  Minesweeper). A runtime
  guide uses required manifest content; its runtime demo map and `guide-demo`
  mode exist only when the game declares interactive demonstrations.
- Shared strategic hint presentation lives in
  `packages/cartridge-design-system`; solving logic, hint identity, stage
  content, board highlighting, validation, stage counts, configured cooldown
  durations/policy, accounting and hint-state persistence stay game-owned. The
  panel is one compact container: title row with a dedicated close, explanation
  area, and bottom previous/next arrows with centred dots. Navigation arrows
  have no separate backgrounds or borders; an arrow with no corresponding stage
  is hidden without shifting the dots/slots. Simple swipes, previous and
  keyboard left/right revisit revealed stages only; forward is the only
  progression action. Keep the circular cooldown ring, no numeric countdown,
  subtle stage motion, and accessible/reduced-motion/reader behavior. Do not
  reintroduce carousel cards, neighbouring previews, padlocks, swipe
  resistance/bounce, nested cards or drag handles. The shared trigger keeps its
  active state while open: pressing Hint always glows the panel without shaking
  or advancing. Closed-panel cooldown fills the trigger without changing its
  dimensions; unresolved hints reopen during cooldown, while no unresolved hint
  gives short shake feedback and starts nothing. The panel fills available
  header space, never moves/resizes/covers the board or controls, and scrolls
  internally on short, reader or enlarged-text viewports. Games with
  multi-tiered/phased strategic hints (Sudoku, Nonograms) bottom-align the board
  and controls in the gameplay area instead of vertically centring them, so the
  header space above the board is as large as possible. Hints never include an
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
  discards them and the next Hint evaluates fresh. Nonograms uses this shared panel from Phase 5 while keeping its own
  hint policy: one `hintsUsed` per newly requested hint (not per revealed
  stage), an eight-second cooldown on each newly revealed stage, per-stage
  cooldown resets, and a pause-aware cooldown persisted with the hint state.
  Zip keeps its existing next-step hint presentation until its own migration.
  Do not add a universal hint engine or game-id branches.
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
  into `main` through PR #108. Phase 5 was approved by the product owner and
  merged into `main` through PR #110. Phase 6 (2048) is implemented locally on
  branch `agent/cartridge-phase6` and awaits product-owner preview, review and
  approval; it is not pushed or merged, and Phase 7 must not start without
  explicit owner authorization. Phase 5 uses the two optional manifest
  extensions approved by the owner on 2026-12-23 (beta declarations and
  conditional Quick Play fields), whose approval was limited exclusively to
  those extensions and recorded in
  [the decision record](docs/cartridge-contract-proposal-beta-and-conditional-quick-play.md).
  Phase 6 adds no platform–game contract change.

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
