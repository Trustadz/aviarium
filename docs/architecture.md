# Aviarium architecture

## Runtime and code map

Aviarium is an npm-workspaces TypeScript application. Vite builds a React
frontend, and TypeScript compiles the Fastify server and the shared modules.
The production server serves the compiled frontend and API from one origin.
One Aviarium process applies migrations, serves requests, and runs background
loops alongside a separate PostgreSQL service. This keeps deployment to two
services and allows browser requests, session cookies, and PWA routes to share
an origin.

| Area | Start here | When changing it |
| --- | --- | --- |
| Navigation and library | [main.tsx](../apps/web/src/main.tsx), [GameCatalog.tsx](../apps/web/src/GameCatalog.tsx), [registry.ts](../apps/web/src/registry.ts) | Check direct navigation, refresh, signed-out and offline states. Check route handling in React, Fastify's HTML fallback, and the service worker. |
| Sudoku play | [RuntimeSudoku.tsx](../packages/sudoku/runtime/RuntimeSudoku.tsx), [Grid.tsx](../packages/sudoku/runtime/Grid.tsx), [rules.ts](../packages/sudoku/src/rules.ts), [contracts.ts](../packages/sudoku/src/contracts.ts) | Keep the runtime, server verification, and persisted saves aligned. Exercise touch and keyboard play, shared controls, hints, pause-aware cooldowns and seed preparation for input changes. |
| Nonograms play | [RuntimeNonograms.tsx](../packages/nonograms/runtime/RuntimeNonograms.tsx), [puzzles.ts](../packages/nonograms/src/puzzles.ts), [contracts.ts](../packages/nonograms/src/contracts.ts), [hint-state.ts](../packages/nonograms/src/hint-state.ts), [presentation.ts](../packages/nonograms/src/presentation.ts) | Keep clue validation, saved marks and hint state, Classic and Color save formats, seeded Quick Play and presentation facts aligned across the runtime and server. |
| 2048 play | [RuntimeTwenty48.tsx](../packages/game-2048/runtime/RuntimeTwenty48.tsx), [Twenty48Board.tsx](../packages/game-2048/runtime/Twenty48Board.tsx), [rules.ts](../packages/game-2048/src/rules.ts), [contracts.ts](../packages/game-2048/src/contracts.ts), [auto-solve.ts](../packages/game-2048/src/auto-solve.ts) | Keep seed reproduction, move replay, score verification, milestone and game-over flow, and Auto Solve aligned across the runtime and server. |
| Zip play | [RuntimeZip.tsx](../packages/game-zip/runtime/RuntimeZip.tsx), [ZipBoard.tsx](../packages/game-zip/runtime/ZipBoard.tsx), [helpers.ts](../packages/game-zip/runtime/helpers.ts), [rules.ts](../packages/game-zip/src/rules.ts), [difficulty.ts](../packages/game-zip/src/difficulty.ts), [generation.ts](../packages/game-zip/src/generation.ts), [game.ts](../packages/game-zip/src/game.ts) | Keep the mandatory unique-solution rule, the human-reasoning difficulty score, varied masked boards, targeted pre-generated seed pool, exact-route drag rule, proof path, checkpoint order, walls, save validation, pause-aware next-step hint cooldown and time result aligned across the runtime and server. |
| Minesweeper play | [RuntimeMinesweeper.tsx](../packages/game-minesweeper/runtime/RuntimeMinesweeper.tsx), [MinesweeperBoard.tsx](../packages/game-minesweeper/runtime/MinesweeperBoard.tsx), [MinesweeperMinimap.tsx](../packages/game-minesweeper/runtime/MinesweeperMinimap.tsx), [rules.ts](../packages/game-minesweeper/src/rules.ts), [contracts.ts](../packages/game-minesweeper/src/contracts.ts), [difficulty.ts](../packages/game-minesweeper/src/difficulty.ts) | Keep seed reproduction, first-click relocation, calculated difficulty and rating, pre-generated seed pool, save replay validation, and time results aligned across the runtime and server. |
| Sokoban play | [RuntimeSokoban.tsx](../packages/game-sokoban/runtime/RuntimeSokoban.tsx), [SokobanBoard.tsx](../packages/game-sokoban/runtime/ui/SokobanBoard.tsx), [board.ts](../packages/game-sokoban/src/board.ts), [generator.ts](../packages/game-sokoban/src/generator.ts) | Keep the classic push-only rules, deterministic five-tier generator, legal-forward-solution proof, save replay, and active-time result aligned across the runtime and server. |
| Local and synced progress | [storage.ts](../apps/web/src/storage.ts), [progress.ts](../apps/server/src/progress.ts) | Check account isolation, reconnect and retry, concurrent edits, and old saves. |
| Leaderboards | [leaderboards.ts](../apps/server/src/leaderboards.ts), [Leaderboards.tsx](../apps/web/src/Leaderboards.tsx), [leaderboards.ts](../packages/game-sdk/src/leaderboards.ts) | Check board grouping, the per-exact-puzzle cooldown, tie ranks, moderation notices, and that a completion still syncs when its result is suppressed. |
| Packs and collection | [GamePacks.tsx](../apps/web/src/GamePacks.tsx), [PackTrail.tsx](../apps/web/src/PackTrail.tsx), [packs.ts](../apps/server/src/packs.ts), [pack-progress.ts](../apps/server/src/pack-progress.ts) | Preserve published pack revisions, built-in pack seeding, visibility, playback and navigation, and the ability to resume a prior revision. |
| Downloads and updates | [offline.ts](../apps/web/src/offline.ts), [game-assets.ts](../apps/web/game-assets.ts), [vite.config.ts](../apps/web/vite.config.ts), [sw.txt](../apps/web/sw.txt) | Verify the generated build. Exercise first install, offline reopen, legacy-download-to-package migration for migrated games, and upgrades when changing cached assets or routing. |
| Authentication and roles | [auth.ts](../apps/server/src/auth.ts), [config.ts](../apps/server/src/config.ts) | Use the existing session and permission helpers. Exercise role changes and account switching. |
| Localization | [messages.ts](../apps/web/src/messages.ts), [api-messages.ts](../packages/game-sdk/src/api-messages.ts) | Keep English and Dutch messages complete and in sync. |
| Startup and persistence | [app.ts](../apps/server/src/app.ts), [migrate.ts](../apps/server/src/migrate.ts), [seed-pool-worker.ts](../apps/server/src/seed-pool-worker.ts), [backup-runner.ts](../apps/server/src/backup-runner.ts) | Check readiness, fresh installs and upgrades, and recovery from failed or interrupted work. |

## Design choices and compatibility

- **A shared, versioned puzzle library.** Published puzzle and pack revisions
  are immutable because saved attempts refer to exact level versions. A pack
  contains ordered chapters, and each chapter owns its metadata, artwork,
  rules, and ordered levels. Pack revisions track changes across the pack,
  including chapter order and chapter settings. Level revisions advance
  independently when a level's puzzle or effective chapter rules change.
  Existing draft rows and hidden pack revisions are retained so historical
  data and saved attempts stay intact after authoring was retired. Keep the
  referenced level revisions available.
- **Back retraces the navigation path; progression is explicit.** Gameplay is
  the only immersive game screen, with no app chrome. The game menu, chapter
  overview, chapter trail, history, guide, leaderboards, library, and account
  screens use the app shell. On desktop the shell is a full-height
  sidebar with the brand, destinations, account, and offline status; there is
  no top header. On phones a non-sticky header carries the brand, account, and
  offline status, and a fixed bottom destination bar stays visible. Pack screens
  reuse the game menu header structure: Back, the game tools, and a title block.
  How to play stays on the game menu. The Back/tools row stays
  pinned while a long chapter trail scrolls; the title scrolls with the page.
  Back returns to the game menu from the pack overview and to the pack overview
  from a chapter trail. Browser, hardware, and in-app back pop the screen the player actually
  visited. Opening a game from Continue, History, or a leaderboard returns to
  that screen; a directly opened URL is seeded with its canonical parents,
  including a pack overview and chapter trail. A completed daily challenge
  opened from its preview image returns to the Challenges screen that showed
  it and never resumes or edits the attempt. Back never starts or resumes a
  level, and the completion screen's roadmap or choose-another action is a
  separate forward action. Keep this rule when adding screens under a game.
- **Game play fits the viewport.** The Sudoku, Nonograms, 2048, Zip, Minesweeper, and Sokoban play screens fill
  the dynamic viewport and size their boards from the space left by the header
  and controls, so the board, inputs, tools, and result actions stay visible
  without page scrolling from phone portrait through ultrawide desktop. Short
  viewports compact the heading and controls, Nonograms derive their cell
  size from both available dimensions, 2048 sizes its square board from the
  shorter viewport dimension, Zip fits its square-bounded masked board, and
  Sokoban sizes its rectangular board from both available dimensions without
  page scrolling. Minesweeper scales its board to the available space. On
  narrow screens, Minesweeper keeps fingertip-sized cells, lets the player drag
  the board, and adds a Fit-board toggle and a tappable overview/minimap so the
  page never scrolls. Menus, catalogs, and long lists may still scroll because
  their content is not a fixed play surface. A new game should follow the same
  rule or explain why its play surface needs to scroll.
- **Sudoku completion feedback is local to play.** A move that finishes a
  conflict-free row, column, or box ripples through that region on either board
  size. Solving the puzzle ripples through the whole board before the result
  dialog. Progress saves immediately, and the ripples are skipped in e-reader
  mode and when the device requests reduced motion.
- **Zip difficulty is proved and measured, not chosen.** Every generated or
  newly published Zip board must have exactly one solution. An exact solver
  counts solutions and distinguishes unsolved, non-unique and unverified
  content. A second, human-like solver reasons about connections across the
  whole board, never the known solution, and records deduction tier, proof
  depth, dependency waves and misleading alternatives. Nine weighted metrics
  produce a score and a level, with an advanced-deduction override. Grading
  canonicalises rotations and reflections and caches by rating version.
  Generation targets a tier with a deterministic generate, uniqueness-repair
  and measure loop, and only RATED boards enter the pool. The shipped labels
  remain Easy, Medium, Hard, Extreme and Genius. Migration 030 clears every old
  Zip leaderboard submission and the retired seed ratings because they refer to
  boards and tiers from the previous engine; saves, completions and published
  levels stay. Published non-unique pack revisions and existing saves are
  grandfathered rather than rewritten.
- **Shared game contracts with game-specific logic.** The renderer-neutral SDK
  defines common types. Each game owns its codecs, rules, and generation. A
  stable ruleset, save format, and generator version let the browser and
  server agree on the meaning of older saves and shared seeds. Check the
  legacy version paths before changing generation or decoding.
- **Beta is per-game metadata, with optional beta content inside a stable
  game.** A game declares `meta.beta` in its own shared
  definition, so parallel game work never edits a shared beta list and several
  games can be in beta at once. The Library marks beta games with a Beta badge
  and tag. The account preference `showBetaGames` is opt-in outside test mode
  (default off) and opt-out with `TEST_ENVIRONMENT=true` (default on), so
  testers see beta games without changing settings; an explicit account choice
  always wins. While it is off, beta games stay out of the Library, Continue,
  the featured carousel, and regular leaderboards, including the catalog,
  personal summary, and direct board links. Saved results are visible again
  when the account re-enables beta games. Direct game links remain available so
  saved games are not lost; daily challenges still follow the server rotation
  regardless of the preference. Beta games are also withheld from daily-challenge selection and
  scheduling in production; test mode includes them so they can be exercised.
  A stable game may also declare beta content data only: `beta: true` on a
  Quick Play choice and `betaPacks` for built-in packs. Nonograms uses this for
  its Color variation and Painted Aviary pack. Backed by the same **Show beta
  games** preference, it hides or resolves only those choices/packs; it does not
  change the game's beta status, existing saves, shared seed codes, historical
  results or leaderboard visibility. This extension was approved on 2026-12-23
  and is recorded in
  [the decision record](cartridge-contract-proposal-beta-and-conditional-quick-play.md).
- **Offline play with server-verified sync.** The service worker handles assets
  and app navigation. IndexedDB stores gameplay data and pending mutations.
  The API verifies account, puzzle version, and claimed completion when
  accepting a save. Retried mutations return the stored result for the same
  ID and payload. Concurrent edits can create a separate attempt. Keep those
  guarantees when changing either side of synchronization.
  The server validates progress against the exact published puzzle revision
  when it exists. A Quick Play descriptor is used only to reconstruct a
  missing revision with a supported generator version. When the server rejects
  an individual save, the browser keeps the mutation for retry and continues
  syncing other saves and preferences. Ordered pack requirements are still
  checked for each save on the server.
  If a beta Quick Play board is missing and its older generator version is
  unsupported, the browser keeps the save on the device and stops retrying it.
  The three permanently retired Sudoku starter revisions from migration 020
  keep their existing saves on the device and leave the sync queue.
- **App updates while online.** The visible app checks its service worker for
  updates at startup, every two minutes, and when it returns to the foreground
  or reconnects. Unreachable servers are handled silently. The Library offers
  Reload once an update is ready, so a check does not interrupt play.
- **Finished-but-unranked runs.** A lost run can be finished without becoming a
  completed attempt. Sudoku uses `lives: 0` when a lives rule runs out, and
  Minesweeper uses the same signal when a mine is hit: the save is not
  resumable, it is absent from Continue and History, and it never posts a
  leaderboard result. A daily challenge closes the attempt without ranking it.
  A win is the completed attempt and carries the result.
- **Aviarium owns the result sheet.** Every game declares a primary scoring
  model and submits data-only results; no game renders its own completion
  overlay, success panel, metrics, actions, or celebration. The shared sheet
  shows only the primary measure while a platform-chosen celebration runs, or
  during a short quiet hold when there is none, expands when that animation
  reaches its handoff point (`finishedAtMs`) or the hold ends, and then shows the
  title, up to four secondary metrics, and the ranked comparison. Games may also
  submit a fresh-run recipe for the platform-owned New game action. Back to menu,
  To pack, Show Challenges, and Leaderboard are platform labels and navigation.
  X removes the modal layer and leaves the finished game visible with its own
  Back and Share usable while the compact score stays docked; the compact sheet
  reopens it. See [the result sheet](result-sheet.md).
  The after-game leaderboard uses the run's challenge type. A daily challenge
  shows the daily board's top three and the viewer with the neighbouring ranks
  from the same best-per-player standings as the full leaderboard; other boards
  pin the player's real best and place the current run as if it were that best
  among other players' bests when it is not already the player's best. The
  current run is not a new official record. A mid-run milestone uses the shared celebration
  backdrop without the sheet. A read-only finished-puzzle review does not open
  the end screen.
- **Leaderboards record every completed sync and declared milestones.** A
  verified completion writes its primary result in the same transaction as its
  completion record. A game can also declare extra results that become eligible
  before completion; 2048 uses that for the active time to its first 2048 tile.
  The score board still waits for completion, so one run can contribute a time
  row early and a score row later, and each save and board stores at most one
  row. Boards group results by the game's settings: Sudoku Quick Play by
  difficulty, Nonograms Classic random boards by measured difficulty tier (old
  Classic results are re-graded into tiers on update; Color size/difficulty
  boards remain), and pack levels by level revision.
  The exact starting grid or clue set is hashed for a 30-day per-puzzle
  cooldown by default; a repeat inside that window is stored as `cooldown` and
  hidden, while a different puzzle posts immediately. A game can opt out when
  its result is a score that varies between runs of the same start; 2048 does,
  so every completed run posts, and migration 029 promotes the 2048 rows that
  the old rule had hidden. Migration 030 reset Zip boards for the new
  difficulty engine, and migration 035 clears all pre-stable Zip submissions
  when Zip leaves beta; completions and saves stay. Standings show the best
  active result per player,
  equal times share a rank, and history remains for moderation. Quick
  Play results keep the exact level and seed code for games with the
  manifest seed-sharing capability, so another player can open the same board.
  Nonogram results do not supply a leaderboard seed code, so their rows have no
  copyable seed chip (Share remains available in play). 2048 declares no
  seed-sharing capability, so its rows expose neither a seed code nor generated
  exact-board replay while its stored seed data remains internal.
  Admins remove a result with a reason; the next
  active time appears, the completion and cooldown stay, and the owner
  acknowledges a once-only notice. There is no opt-in and no per-seed board.
  Each game declares its boards and result interpretation through the shared
  leaderboard registration point; Sudoku, Nonograms, 2048, Zip, and Minesweeper
  implement it. Migration 034 backfills the 2048 time board from existing saves
  that recorded the milestone, including unfinished runs; other historical
  completions are not backfilled. Suppressed results never remove the completion.
  The web leaderboard keeps the player in view: the leaderboard catalog and game hub lead
  with the signed-in player's latest active posting (`recorded_at`, not their
  best) and best current rank (lowest rank, then more players, then recency),
  scoped globally and per game. Board pages show a `Your best` strip, the top
  ten with a `Show 20` reveal, tie rails, a highlighted viewer row, and avatars
  for the podium and viewer through the authenticated
  `/api/users/:id/avatar` endpoint; other rows use initials. Quick Play rows
  expose a copyable seed chip and an exact-board play action, while level
  boards omit the Board column. The admin panel filters by game and status and
  keeps removed results collapsed. Test deployments may backdate a posting
  with the test-only `seedRecordedAt` mutation field for the API-driven mock
  seeder; production ignores it.
  On phones the hub and board keep their back/copy bar sticky, the board table
  collapses to rank, player and time with a 44px Play action and no seed chip,
  `Your play` stays two-up down to 360px, Quick Play is two-up down to 360px,
  and the admin table reveals results twenty at a time. Long removal reasons
  scroll inside the dialog, and 200% text must not introduce horizontal page
  overflow.
  Standings also expose an **All records** view that pages through every
  active result, including multiple results from one player, without the
  best-per-player cap. Pack cards aggregate entire packs across their
  chapters: a player's total is the sum of their best active time on every
  level, ranked only when every level is present, with avatars in the pack
  table, mini top-three lists, and each level's best row. On phones the profile sits in the non-sticky header so the
  bottom destination bar keeps its labels.
- **The server owns permissions.** Pocket ID supplies identity in the normal
  login flow. PostgreSQL stores Aviarium sessions and roles. Accounts are users
  or admins; the authoring-only Editor role was retired and existing editor
  accounts fall back to users in migration 037. Use `requireUser` and the admin
  permission check as appropriate, and enforce resource ownership in the
  server operation. Write requests must match the configured origin. Local-only
  play and loopback test sessions have distinct behavior.
- **PostgreSQL coordinates durable work.** The seed pool's generation and
  grading loop runs in its own worker thread, so a long fill never blocks HTTP
  request handling. Published pack data is immutable and built-in packs are
  verified before seeding. Legacy authoring job and draft tables remain in the
  database for data retention, but no process consumes or exposes them. Backups
  run inside the app process.
- **Schema upgrades travel with the app.** Startup applies the sorted SQL
  files in [migrations](../apps/server/migrations/) in a transaction under an
  advisory lock. The ledger records filenames. Add a new numbered file for a
  schema or data change and preserve files already applied by deployments.
  Check open PRs for numbering collisions and verify upgrades with existing
  data when the change affects it. Use the existing transaction helper in
  `config.ts` for multi-step writes.
- **Verification and shipping are separate.** [Verify](../.github/workflows/verify.yml)
  tests PRs and `main`. [Publish container](../.github/workflows/container.yml)
  runs on explicit dispatch from `main`, verifies again, versions the image
  from Git tags, and publishes the corresponding release. Use
  [the release instructions](../README.md#publish-a-release) for a release.

## Application and game registration

The library, account permissions, and game workflows are modules inside the
application. A new game contributes a data-only cartridge manifest with its
required How to Play content, a self-contained runtime entry and a server
`GameDefinition`. It does not contribute a legacy browser adapter. The generated
manifest registry supplies its browser metadata and runtime discovery.

- Declare a game in a data-only cartridge manifest under `packages/<game>/cartridge.manifest.json`, with its game-owned locale resources and required structured guide content. After all required files, assets and server adapter registration exist, run `npm run cartridges:generate` to build the generated registration; do not hand-edit it. Aviarium assigns the `/games/<id>` route and derives library metadata, artwork, theme tokens, guides, options and capabilities from the manifest. See the provisional [cartridge contract](cartridge-contract.md).
- Register the executable server definition through [cartridge-adapters.ts](../apps/server/src/cartridge-adapters.ts). The registry and [games.ts](../apps/server/src/games.ts) derive their runtime/compatibility views from the definitions and generated manifests. The definition supplies content and save parsers, pack verification, optional generated-level resolution, optional leaderboard board grouping and result interpretation, and any game-specific routes. Shared pack routes are under `/api/games/:game/packs`.
- A new runtime game does **not** register in [registry.ts](../apps/web/src/registry.ts) or [cartridge-definitions.ts](../apps/web/src/cartridge-definitions.ts). Those maps and the legacy `Player`, preview, guide-demo, seed and offline bridges are now unused and are scheduled for Phase 9 removal. Do not add a new game or copy those mechanisms. Aviarium owns the Library and card presentation, the game menu, result sheet, leaderboards, Challenges and pack chrome; games do not supply their markup or CSS. See [presentation ownership](game-contract.md#presentation-ownership).
- A game's self-contained runtime entry, workers, styles and declared resources are declared in the manifest and built by `scripts/build-cartridges.ts` when the entry lives under `packages/<game>/runtime/`. Runtime games have no browser game implementation outside that package; the production service worker caches each package generation and serves app-route requests from the cached shell while auth and other server routes remain network-only. No game still uses the manifest runtime metadata and [game-assets.ts](../apps/web/game-assets.ts) offline list; the remaining legacy offline shell is scheduled for Phase 9 removal.

The shared types, pack progression rules, and attempt metadata live in `packages/game-sdk`. A game can supply a different puzzle and board representation. Sudoku keeps its existing flat save and pack fields. New games can store a published level's game-specific payload in the `content` column. Level and pack identifiers are unique across the library. Prefix new built-in and generated IDs with the game ID. Existing Sudoku IDs stay valid.

## Cartridge architecture migration (Phases 1–7 complete and merged; Phase 8 implemented locally on branch `agent/cartridge-phase8`)

Aviarium is moving from an executable browser game registry to data-only
cartridge manifests, self-contained game packages and an isolated runtime host.
The approved architecture and phased plan are preserved in
[the migration specification](cartridge-architecture.md);
[the Phase 0 report](cartridge-phase-0-report.md) records the browser mechanism
evidence. Phase 1 established the data contracts. Phase 2 implemented the
platform-supplied opaque runtime host, protocol, packaging, production service
worker integration, platform gameplay shell and the Sokoban proof. Phase 2 was
approved by the product owner on 2026-12-18 after the mandatory Android/iOS
installed-PWA gate and merged into `main`. Phase 3 completed the Sokoban
migration and was merged into `main`. Phase 4 completed the Sudoku migration, was approved by the product owner on
2026-12-23 after confirming historical-save and shared-seed-code compatibility,
and was merged into `main` through PR #108. Phase 5 (Nonograms) was approved by
the product owner and merged into `main` through PR #110 on 2026-12-26. Phase 6
(2048) was approved by the product owner and merged into `main` through PR #111
on 2026-12-27. Phase 7 (Zip) was approved by the product owner and merged into
`main` through PR #115 on 2026-12-27. Phase 8 (Minesweeper) was authorized by
the product owner on 2026-12-27 and is implemented locally on branch
`agent/cartridge-phase8`; it awaits product-owner preview, review and approval.

Separately from the migration phases, the product owner approved the
platform-owned strategic hint panel and its scoped runtime/presentation contract
change on 2026-12-26. It was merged into `main` through PR #113. The decision record is
[the platform-owned strategic hint panel record](cartridge-contract-proposal-platform-hint-panel.md);
implementation notes and verification are in
[the platform-owned strategic hint panel](platform-hint-panel.md). Contract
changes follow
[the cartridge contract governance](cartridge-contract.md#contract-governance);
approval of a game migration, a new game, a phase or a PR does not authorize
one.

- `packages/cartridge-sdk` owns the manifest schema, capability and theme
  validation, the generated registry, the presentation-fact contract and the
  dependency boundary checker.
- `packages/cartridge-runtime` owns runtime protocol v3 (current), the runtime
  client, the message guard, contract↔protocol mapping and package
  compatibility/data-URL helpers. The host accepts contract and protocol
  versions [2, 3]; cached contract-2 packages keep their embedded hint panel
  and protocol 2, while contract-3 packages use the platform panel and protocol
  3. Protocol v3 adds the `hint` snapshot and `hintAction` intent.
- `packages/cartridge-design-system` owns shared control CSS, the standard
  gameplay page shell/header, the game-placed strategic hint trigger (active
  state, closed-panel cooldown fill and shake feedback), standard platform label
  keys and the design-system version marker. It no longer renders or styles a
  hint panel. It is bundled into each cartridge runtime and its classes are
  shared with the platform top bar.
- `apps/web/src/PlatformHintPanel.tsx` and `platform-hint.css` own the
  platform-rendered strategic hint panel: inline bold technique title and
  normal-weight explanation, upper-right close, compact revealed-stage
  navigation and dots, circular cooldown ring, focus/Escape/pause/accessibility
  behavior, reader-mode tokens, 200% text and short-viewport scrolling. The
  panel is a non-modal overlay over the platform top bar and runtime header,
  positioned from the runtime's `playAreaTop`; board and controls stay
  stationary and interactive. `CartridgePlayer` mounts it and makes covered
  platform chrome inert/`aria-hidden`.
- `packages/*/cartridge.manifest.json` describes each shipped game. It contains
  data only: metadata, artwork references, theme tokens, capabilities, standard
  controls, menu actions, Quick Play options, required guide content with
  optional demo references, localization resources and runtime package metadata.
- `packages/game-sdk` remains the shared executable game contract. The server
  registry joins manifest ids to explicit `GameDefinition` adapters; browser
  runtime games are composed from the generated manifests, while the legacy
  browser adapter maps are empty. Sokoban's gameplay lives in
  `packages/game-sokoban/runtime/`, Sudoku's in `packages/sudoku/runtime/`,
  Nonograms' in `packages/nonograms/runtime/`, 2048's in
  `packages/game-2048/runtime/`, Zip's in `packages/game-zip/runtime/` and
  Minesweeper's in `packages/game-minesweeper/runtime/`. The game runtime UI may
  use permitted framework libraries
  (React)
  and game-agnostic shared packages, but it may not import platform modules or
  the legacy game UI. The shared game logic under `packages/<game>/src` remains
  framework-free; the boundary checker classifies the runtime directory
  separately.
- `apps/web/src/cartridge-host.ts` creates the opaque-origin `sandbox="allow-scripts"`
  iframe, verifies the package, supplies only declared resources and workers,
  validates the private-port protocol and destroys the runtime on leave.
  `apps/web/src/CartridgePlayer.tsx` owns the top bar, Pause/Resume, Reset,
  Share, test-only Auto Solve, paused/dialog/overlay suspension and result/new
  game integration, and mounts/positions the platform hint panel (hiding it on
  pause, Reset, Share and result, and restoring gameplay focus on ordinary
  close). The host negotiates protocol 2 or 3 from the package contract version.
  The player CSS owns the device bottom safe-area inset while the runtime
  gameplay page supplies only an 8px inner bottom gap. Neither module branches
  on a game id.
- `scripts/build-cartridges.ts` emits self-contained main modules, workers,
  bundled styles and declared resources with SHA-256 integrity metadata. The
  production service worker caches the application shell and versioned package
  generations; the host verifies compatibility/integrity and may fall back to a
  previously downloaded compatible generation. The platform service worker does
  not control the opaque runtime document.
- The serving HTML carries a per-response CSP nonce. The platform CSP allows that
  nonce and Blob workers; the child document has a stricter CSP with no network
  connections, frames, objects, base changes or forms.
- Presentation facts are optional versioned data on saves and completions
  (`saves.presentation`, `completions.presentation`) and on individual level and
  pack records (`published_levels.presentation`, `pack_revisions.presentation`,
  migration `039-cartridge-level-pack-presentation.sql`). The generic
  `GameDefinition.presentation` hooks and shared-surface renderer are in place;
  each game phase supplies its own facts. Facts never replace game state or
  server validation.
- Platform-owned palette tokens are concrete colours in the manifest. Game CSS
  may keep internal custom properties inside the runtime document; game CSS does
  not enter the platform document. Shared surfaces use static manifest artwork;
  the old game preview and sample adapter methods and preview components were
  removed.
- The import graph check in `packages/cartridge-sdk/src/boundary.ts` rejects
  game-to-game, game-to-platform, shared-package-to-game and undeclared
  platform-to-game imports, including re-exports, dynamic imports and indirect
  routes. It classifies declared runtime directories as game runtime UI:
  framework libraries are allowed there, platform and legacy game UI imports
  are not, and framework-free game logic may not import runtime or legacy UI.
  The shrinking legacy adapter list and the runtime directories are explicit in
  `architecture-config.ts`.
- The contract is provisional. Do not freeze it before the isolation mechanism
  and all six games are verified. Extensions require product-owner approval.
  The remaining transitional legacy bridges are recorded in
  [the deferred work record](cartridge-deferred-work.md).

See [the cartridge contract](cartridge-contract.md),
[the platform hint panel decision record](cartridge-contract-proposal-platform-hint-panel.md),
[the platform-owned strategic hint panel](platform-hint-panel.md),
[the Phase 1 baseline](cartridge-baseline.md),
[the deferred work record](cartridge-deferred-work.md),
[the Phase 5 report](cartridge-phase-5-report.md),
[the Phase 5 verification](cartridge-phase-5-verification.md),
[the Phase 4 report](cartridge-phase-4-report.md),
[the Phase 4 verification](cartridge-phase-4-verification.md),
[the Phase 3 report](cartridge-phase-3-report.md),
[the Phase 3 verification](cartridge-phase-3-verification.md),
[the Phase 2 report](cartridge-phase-2-report.md),
[the Phase 2 verification](cartridge-phase-2-verification.md) and
[the Phase 1 report](cartridge-phase-1-report.md) for the current details.

## Levels and checks

Sudoku givens are row-major digits. Classic and Diagonal use 81 cells, and Mini uses 36 cells with 2 × 3 boxes and digits 1–6. Zero means empty. Published data is immutable and pack revisions form the shared library. Previous revisions remain available for saved attempts. Built-in packs are verified before seeding, and existing authored revisions, draft rows and visibility flags are retained. The Studio draft, validation job and publish workflows are retired. Users can play every published game and manage their profile, preferences, and device settings. Admins also have administration access. Migration 037 retires the Editor role and moves existing editor accounts to users without changing their saves.

New Sudoku publications use a deterministic, easiest-first logical solver. Easy uses singles, Medium adds pairs and locked candidates, and Hard adds techniques such as triples and X-Wing. Extreme requires an advanced technique and Genius uses at least three distinct Extreme families in the logical solve. Search is used to verify uniqueness, while grading, hints, and playback use named deductions. An incomplete logical solve needs review. Older puzzle revisions retain their published grades. Quick Play v2 uses verified puzzle pools and seeded grid transformations, and checks that the transformed board keeps its requested grade. Once Sudoku is downloaded, the runtime package's declared worker creates random or seeded Quick Play puzzles online or offline. The runtime keeps the existing seed-derived puzzle ID. On the first sync for an unknown puzzle, the server regenerates its grid from the seed, difficulty and generator version before accepting the save. A shared `AVS1.` seed code carries the game, generator version, raw seed, board settings and played options. Mini codes also carry the board size and use separate Quick Play boards for Easy and Medium. The platform-owned Play Seed screen now accepts only that raw code, lets the cartridge validate and prepare it, and offers Start after success. It does not expose board-generation parameters or gameplay preferences and does not warn about changing board settings; the game owns validation. Sender options in a shared code remain in the format for compatibility but are not adopted by the receiver. Gameplay settings are captured from the receiver when the attempt starts. The installed web app can receive the code through the share sheet on browsers that support share targets.

Sudoku hints are progressive: a named technique, then board highlights, then the exact placement or elimination. Sudoku owns the solving logic, stage content and highlighting, validation, stage counts, game-configured stage cooldown durations, accounting and the elimination's target highlighting; hints never offer an Apply/solve button, so the player applies the deduction themselves. Aviarium renders the strategic hint panel itself (runtime protocol v3, merged through PR #113) from the runtime's `hint` snapshot; the shared design system keeps the game-placed trigger. The panel is a non-modal overlay over the platform top bar and runtime header, positioned from the game-reported `playAreaTop` with an 8px gap above the playable content, and never moves, resizes or covers the board or controls; the top bar and covered notices become inert/`aria-hidden`, the runtime header stays inert/`aria-hidden`/visibility-hidden, and the board and controls remain interactive. Its content scrolls on short, reader or enlarged-text viewports. The panel shows the technique title inline bold followed by ` – ` and the explanation in normal weight, an upper-right close, and a compact bottom navigation row with previous/next arrows and centered stage dots; there is no panel lightbulb. Arrows have no separate backgrounds or borders and are hidden without shifting layout when no corresponding stage exists. The forward arrow has a circular cooldown ring instead of a visible number. There is no carousel, neighbouring preview, padlock, resistance/bounce, old progression fill/time control, drag handle or hints-used counter. Simple horizontal swipes, previous and keyboard left/right only revisit already-revealed stages; the forward arrow is the only way to reveal the next stage and only when the cooldown permits. The navigation row and dots keep their place. While a hint is open, player moves (correct, incorrect, unrelated, notes or undo/redo) never close, replace or change it, and pressing Hint only glows the existing panel. The closed button shows a non-numeric gradual cooldown fill; pressing it evaluates the stored deduction against the current board, reopening still-relevant or partially applied advice at its previous stage even during cooldown, or clearing it and requesting a new hint once the remaining cooldown permits. No available hint during cooldown gives short shake feedback. Each newly revealed stage counts as one hint use and starts its own configured cooldown; stage content is revealed without automatic application. Dismissing, reopening or revisiting costs nothing and does not restart the cooldown; cooldown only restricts new information. The cooldown is pause-aware: pause hides and unmounts the panel, resume remounts and refocuses it at the same remaining time, and applying a move, dismissal, navigation or unrelated moves never starts or resets it; only requesting a hint or revealing a new stage triggers it. Close/Escape dismisses without evaluating or charging the original deduction and adds no correctness feedback; Escape works from the platform panel or gameplay focus, and focus moves to the panel on open and returns to the gameplay document/trigger on ordinary close. On the next Hint press the game evaluates it against the current board: still relevant (including partially applied) reopens immediately at the previous stage for free; fully applied or no longer relevant clears it and requests a new hint, respecting the remaining cooldown. Reset and completion (including Auto Solve) hide the panel and clear the hint; completion keeps its normal result flow. Conflict/no-solution/no-hint messages are not deductions: they are not persisted, charged or cooled down, but while open they also stay unchanged under moves until closed. The original hint identity, revealed/viewed stages, open/dismissed panel, usage and remaining cooldown are persisted in Sudoku's game-owned attempt save; restore preserves them regardless of later board changes and evaluation happens at the next Hint press. Historical saves without hint state restore no hint and invent none. The runtime sends no per-tick hint messages: the platform interpolates the cooldown ring and accessible label locally between snapshots and asks for close/previous/next/reveal via `hintAction`. Hint targets use a subtle cell background and solid perimeter outline so automatic and manual notes remain legible; candidate emphasis is used for elimination updates. The per-attempt `hintsUsed` count is saved and reported as a completion presentation fact, which remains informational and never participates in ranking. The panel itself no longer displays a counter. Leaderboard rows render the declared `Hints used` fact when present; historical results without facts keep their stored shape. Effective availability combines the player preference with the pack rules. Zip's game-owned next-step hint and pause-aware seven-second cooldown remain in its Phase 7 runtime. Nonograms uses the same platform panel while keeping its own hint policy: one `hintsUsed` per newly requested hint, an eight-second cooldown on each newly revealed stage, per-stage resets, pause-aware cooldown and saved hint state; see [the Nonograms game doc](games/nonograms.md#hints) and [the platform-owned strategic hint panel](platform-hint-panel.md).

## Packs

Packs are published, read-only collections. Each packed level belongs to a
chapter, and chapters belong to a pack. The registered game supplies pack
materialization, built-in snapshots, and verification. Studio authoring, its
draft synchronisation, level editors, and its publish API are retired. Existing
pack revisions, draft rows, hidden packs, and visibility flags remain in
PostgreSQL without being deleted, and published packs keep their playback and
progress routes. Every shipped or historically authored level belongs to a
pack; the pre-pack built-in Sudoku starters are retired, while legacy standalone
publications appear in recovered packs without changing their existing level or
save keys.

A pack revision determines chapter order, chapter metadata, and each chapter's rules, artwork, and level order. Stable level IDs survive changes in order and movement between chapters, and each level has an independent revision. Changes to givens or effective chapter rules create a new level revision. Level access lives on the chapter. Levels inherit gameplay defaults and may override the controls supplied by the game. Chapters always unlock in order: chapter 2 stays unavailable until every level in chapter 1 is complete, and the server rejects saves for a locked chapter even through direct links or resumed attempts. Within an unlocked chapter, its in-order setting controls level access. Ordered chapters preserve access earned on earlier snapshots, count inserted levels toward completion, and allow players to continue from the next new stop. The pack overview shows one card per chapter with its locked state and any chapter artwork, and each unlocked chapter trail opens at that chapter's next stop above the information card.

Each game registers its built-in packs and bundled artwork lives in `apps/web/public`. Sudoku registers Budgies and Nonograms registers Sulphur-crested Cockatoos. Each pack has a 108-puzzle, six-chapter campaign and uses its existing illustration. The original starter revisions stay available for attempts and deep links. Their puzzle IDs and revisions also appear in the expanded campaigns so completed puzzles count on both trails. The trail labels verified starter-pack solves and uses one request per chapter to load compact standings for the exact puzzle revisions. These standings use each player’s best posted result and show up to three consecutive players around the viewer. The results dialog uses the same standings after syncing the completed attempt. Bundled cover and chapter artwork can be added to existing snapshots without changing puzzle identities.

For a subsequent built-in expansion, retain the released snapshots and register the new pack revision after them. Reuse the IDs and explicit level revisions for unchanged puzzles, even when moving them to other chapters. Assign new IDs to added puzzles and bump a level's revision when its board, ruleset, or effective gameplay rules change. A chapter may contain mixed board sizes and variants supported by that game. The level's content and rules select the solver and player behavior. Chapter rules supply defaults for aids and challenge settings, and the trail shows level overrides before play.

A pack may contain one level in one chapter. Nonograms built-in packs verify their levels by logical deduction. Published pack archives and their import/export endpoints were retired together with Studio authoring.

## Saves and offline storage

Nonograms stores row and column clues as level content with a versioned mark grid and undo history in each attempt. Its runtime accepts 5 × 5, 10 × 10 and 15 × 15 boards. A level is either Classic (numeric runs) or Color (runs with a color plus a named palette). Color clues allow different colors to touch and require a gap only between runs of the same color. Save format 1 keeps the original Classic marks; format 2 stores blank and palette-slot marks for a Color level, so old saves and levels keep their meaning. Both variations are verified by line deduction. Packs can override clue conflict highlighting, timer visibility and hint availability per level. Nonograms uses the game-placed shared strategic trigger and the platform-owned strategic hint panel; a hint has a named line deduction, the squares it forces, then the exact square to fill or cross out; the hint never offers a button that applies it, so the player marks the named square themselves. The hint names the actual line situation (a single placement, a full or empty line, an overlap, marks narrowing the line, or an unreachable square), so a line with only one answer never claims an overlap. The panel overlays the platform top bar and runtime header from the game-reported playable-area top with an 8px gap above the playable content, and never moves, resizes or covers the board or controls; covered platform chrome becomes inert/`aria-hidden` and the runtime header stays hidden. Pause, Reset, Share and the result state hide the panel; resume remounts and refocuses it; Escape from either the platform panel or gameplay dismisses only the hint. Hints use the game's one-per-request accounting: requesting a hint increments the per-attempt `hintsUsed` count once, not once per revealed stage, while each newly revealed stage starts its own eight-second cooldown. The cooldown is pause-aware, survives reloads and resumes with the same remaining time; the original hint, its revealed/viewed stages, open/dismissed panel, usage and remaining cooldown persist in the game-owned save, and restore preserves them regardless of later board changes. Historical saves without hint state restore no hint. While a hint is open, player moves (correct, incorrect, unrelated, notes or undo/redo) never close, replace or change it, and never start or reset the cooldown; pressing Hint only highlights the panel. Close/Escape dismisses without evaluating or charging it and adds no correctness feedback; on the next Hint press the game evaluates the original deduction against the current board: still relevant (including partially applied) reopens immediately at the previous stage for free, while fully applied or no longer relevant clears it and requests a new hint respecting the remaining cooldown. Reset and completion (including Auto Solve) clear the hint. Conflict and no-hint messages are not deductions: they are not persisted, charged or cooled down, but while open they also stay unchanged under moves until closed. Hints and Show timer are declared in `options.playOptions` and edited in the platform-owned **Game settings** surface (stored in `gameSettings` with the legacy `nonogramHints`/`nonogramTimer` flat keys as fallback); pack rules still override them, and Quick Play no longer carries Options. Classic Quick Play keeps its newer v2 generator: difficulty owns the board size (Easy 5 × 5, Medium 10 × 10, Hard 10 × 10 or 15 × 15, Extreme and Genius 15 × 15), uses a measured difficulty tier and a seed, generates in the runtime worker and is regenerated by the server when progress first syncs. Color Quick Play keeps the older v1 generator with its separate Grid size (5, 10 or 15) and Easy/Medium/Hard; Extreme and Genius are Classic-only. Quick Play's Variation field is hidden when only Classic is offerable and Grid size is offered only while Color is selected, via the approved conditional field declaration; inactive fields are omitted from generation input. Color and the built-in Painted Aviary pack are beta content declared data only (`beta` choice and `betaPacks`) and gated by the account's **Show beta games** preference, while Classic is always available and the game stays stable. Newly generated v2 Classic levels use the `Classic` title while frozen v1 Classic keeps `Random puzzle`; historical stored titles remain. Level presentation facts are `gridSize` (a `5x5`-style text token, since the fact grammar disallows spaces and `×`) and Color `colors`; locally prepared levels carry the same facts for offline History. Nonogram has no completion presentation facts and no leaderboard hint annotation. Both boards use the same full-width grid and omit a separate status rail. Classic dims a completed clue line and shakes a conflicting one in red; Color darkens completed clue boxes and shakes a conflicting line without changing its clue colors.
Nonogram difficulty is measured by a deterministic human-style solver and a versioned weighted score; the [difficulty design](nonogram-difficulty.md) records the technique tiers, formula, generator, and compatibility rules.

The shared attempt identifies game, level ID and revision, ruleset, and save format. It tracks elapsed time and completion. Sudoku supplies the entries, note masks, and bounded undo/redo. Dexie saves the latest local state and pending upload. Server mutations are idempotent by UUID. A stale base revision creates a separate attempt rather than overwriting the server snapshot. Verified completion is stored independently of individual attempts.

Foreground sync runs when an authenticated player visits the library, returns to the foreground, or reconnects. Active play checkpoints locally until returning to the library or puzzle list. Account identity is checked on authorization-sensitive sync requests. Synced preferences merge field updates. Theme and e-reader mode are device-local. Games use the device's light or dark mode with their own palettes. Personal gameplay settings are declared by each game through `options.playOptions` and edited in the platform-owned per-game **Game settings** surface; they are stored per player and per game in the platform-owned `gameSettings` namespace with legacy flat-key fallback. New attempts capture the receiver's current settings, existing attempts retain their saved settings, and pack/challenge rules still override aids they disable. Quick Play and Play Seed no longer carry gameplay switches. The library and pack endpoints require an account. Saves and the synchronization queue are keyed by account ID.

The production service worker caches the library shell and bundled artwork, and installs game assets when a game opens. When an inherited legacy game migrates to a packaged runtime (Nonograms in Phase 5), an online check also migrates an existing legacy download cache: the packaged generation is stored first and the old cache removed only after success, with saves kept separately. The boot shell is installed independently of artwork so a failed image cannot leave the installed PWA without a worker; the shell is also addressable at `/`, missing boot assets and artwork are repaired on online checks, and the worker returns a fallback page rather than a network error when no shell exists. Standalone mode suppresses browser pull-to-refresh where supported while the device reports that it is offline. An online reload checks for a service worker update on startup. Enable **Manage installs** in **Device settings** to reveal download removal on library cards. Removing a download preserves saves and their versioned puzzle references. Downloads are specific to the browser and are removed after 30 days of inactivity once the server is reachable. While offline, the browser can reopen downloaded games until its last verified session expires. The initial session check times out and falls back to the cached session/offline mode when the request hangs, so an installed iOS PWA does not remain on the checking state. Signing out clears the cached session. API and authentication traffic stay network-only.

## Daily challenges

Daily challenges are a platform-owned scheduled drop. Aviarium stores the
series, occurrence, slot, attempt and challenge-result grains; generates and
persists the exact level once; claims one attempt per player per game; closes the
challenge board at the next reset; and exposes the current day, a closed day and
a seed replay. A game supplies its normal generation, attempt validation and
result interpretation; it does not implement scheduling, boards, attempts or
challenge UI. Challenge-capable games are derived from the shared `GameRegistry`: a
`GameDefinition` with `generation` and `leaderboard` is automatically eligible,
and its `challenge.optionGroups` drive the admin and scheduler. Sudoku,
Nonograms, and Zip also expose gameplay rule groups: all three expose hints and
the timer, and Sudoku adds note and mistake aids. 2048 and Zip contribute their
generation tiers. Sudoku, Nonograms, 2048, and Zip are challenge-capable in
production, as are the beta Minesweeper and Sokoban in test mode; X can be 1 or 2,
and each
enabled game contributes at most one slot. In production, the beta games
Minesweeper and Sokoban are withheld from daily-challenge selection and
scheduling. A newly available game is not inserted into an existing rotation
until an admin selects it. Other pack-rule variants remain
a future option-group extension.

Occurrence boundaries use an instance-wide IANA timezone from
`TZ` (Compose defaults it to UTC) and an admin reset minute. Spring-forward gap
times resolve to the first valid instant after the gap; fall-back repeats use
the earlier instant. A day with less than two hours remaining is not created.
The daily board closes at `ends_at`; a late completion is saved but not posted.
The closed day exposes a replay seed, which launches a normal generated game and
posts to the general board, not the closed daily board. The Challenges page
shows each game's top three plus the viewer's immediate neighbours, a
completion count of completed players over distinct players who entered,
separate **Leaderboard** and **view game** actions, and a month calendar
for available history in the occurrence timezone. Challenge levels use
`source='Challenge'`, `catalog_visible=false`, and are rejected by normal
progress mutations. Challenge results use `board_kind='challenge'` and
`board_key='challenge:<slotId>'` and are excluded from general cooldowns,
player summaries and board selection. The leaderboard time is the game's active
elapsed time, the same value the in-game timer shows; time away from the game
does not count. The pure boundary helper is
[`challenges/time.ts`](../apps/server/src/challenges/time.ts); the API and
product rules are documented in [daily challenges](challenges.md).
## Rated seed pools

Games that expose `generation.rate` and `generation.ratingTiers` opt into the
generic rated seed pool. The platform stores the approved catalog in
`game_seed_ratings`, per-game settings in `game_seed_pool_settings` and each
account's plays in `game_seed_plays`. A play never consumes a board globally:
the board is hidden only from the player who played it, so different players can
receive the same board. The worker maintains the shared catalog at
`target + max(played by one account)` for every tier, which keeps every player at
or above the configured unplayed reserve. The target is one number per game
(250 per difficulty by default), not a separate admin field per tier.

Approved boards are stored with their seed when the game's `store_content`
setting is on. Storing content is the default and is exposed as a per-game admin
switch; with it off the catalog keeps only seeds and ratings and the client
rebuilds the board from the seed. Clients download the seed list per tier and,
when content is stored, the finished boards too. The cache is scoped per account,
played boards are removed locally, and the client tops up when connectivity
returns, the cache ages, or the tier is drawn down. Offline play uses the cached
approved boards; a cold cache falls back to the bundled curated boards. Seed
plays are reported per account for history and for on-demand rating of pasted
seeds. Daily challenges reserve a challenge-unused approved seed for the
selected tier; the platform marks it challenge-used and the worker tops that
reserve back up. If the reserve cannot supply a tier, challenge generation falls
back to the normal generate-and-rate loop. A game must not add its own seed
table, scheduler or pool route; expose the rating hooks and reuse this module.

Games whose board also depends on a generation option can declare optional
hooks. `generation.seedForTier(tier, nonce)` returns a seed that carries the
tier, so the one seed column can rate every tier. `generation.ratingTierKey`
names the challenge option group that selects the tier (default `tier`). Zip
pioneered the pool; Minesweeper reuses it with tier-prefixed seeds and its
`difficulty` option group. Zip also opts into stored board content because
reconstructing a Genius board from its seed requires the uniqueness repair;
Minesweeper is cheap to rebuild. Sudoku and Nonograms are unchanged. Sokoban's
difficulty also changes generated content, but its compact deterministic
generator stays under the two-second budget, so it generates locally and does
not opt into the pool.

The build-generated runtime game metadata exposes the declared ordered rating
tiers. The generic runtime Quick Play and Play Seed screens use that metadata to
warm and select approved seeds, pass a selected seed through the existing
seed-review input and report prepared plays through the shared pool helpers, so
runtime pool games keep the same catalog, offline cache and play history without
a game-id branch.

## Game contract

The shared game contract is documented in [game contract](game-contract.md) and
the provisional data contract in [cartridge contract](cartridge-contract.md). A
game supplies its level/attempt codecs, generation, pack materialization, its
primary scoring model, data-only result submission and optional level/pack
presentation facts; the platform owns routing, packs, leaderboards, saves, daily
challenges, the result sheet and the isolated runtime host. The Sudoku,
Nonograms, 2048, Zip, Minesweeper, and Sokoban `GameDefinition` adapters, the
runtime registry and a fake-game fixture are in place. The generated cartridge
registry is built from their manifests and is the discovery source for the
server and browser registries. `packages/cartridge-runtime` carries the isolated
protocol, and `packages/cartridge-design-system` the shared platform controls,
gameplay header/page shell and game-placed strategic hint trigger. The
platform-owned strategic hint panel lives in
`apps/web/src/PlatformHintPanel.tsx` and `platform-hint.css` and is mounted by
the player shell. Sokoban (Phase 3), Sudoku (Phase 4), Nonograms (Phase 5,
merged through PR #110), 2048 (Phase 6, merged through PR #111), Zip
(Phase 7, merged through PR #115) and Minesweeper (Phase 8, implemented locally
on branch `agent/cartridge-phase8`) use the isolated runtime with the shared
gameplay header; Sudoku and Nonograms use the platform hint panel. No game
remains on the legacy browser adapter. The server compatibility map is
built from the definitions and injected into the platform registrations. Daily
challenges now derive their registry from the same definitions, so a new game
with `generation` and `leaderboard` is eligible without a challenge adapter. Game
modules no longer own routes: generic `/api/games/:game/quick-play` and
`/api/games/:game/levels/:id/:revision` live in `game-routes.ts`; the old
Sudoku authoring routes, quick-play, level and `/api` pack aliases are removed.
The legacy `ServerGame` compatibility adapter remains for transitional server
composition; a new game supplies a `GameDefinition`, not a separate server
adapter shape. On the web, board identity, initial save creation and pack level
materialization come from the shared definitions for legacy games; runtime
games use server-materialized pack levels and board keys cached with the pack.
No game still has a `WebGame` player, presentation or bridge surface; the
remaining temporary legacy shell is scheduled for Phase 9 removal. Runtime games
have none, and new games must not add one.

## Current scope

The platform ships Sudoku, Nonograms, 2048, Zip, and the beta games
Minesweeper and Sokoban, player accounts and roles, built-in published packs,
local and server progress, completion history, leaderboards, and scheduled
PostgreSQL backups. Studio authoring, draft and publish endpoints, pack
import/export, and the Editor role are retired; existing authored levels, pack
revisions, hidden packs and local drafts remain stored. It also ships chaptered Sudoku and Nonograms
packs and seeded Quick Play. Nonograms runs in the isolated runtime from Phase 5
(merged through PR #110), using the shared header/controls and game-owned
save/hint state; its legacy browser player is removed. Sudoku and Nonograms
use the platform-owned strategic hint panel without changing game hint policy.
2048 runs in the isolated runtime from Phase 6 (merged through PR #111) with
Pause/Resume, test-environment Auto Solve, the score and time boards, milestone
celebrations and internal deterministic seeds; its legacy browser player,
guide, History destination and user-facing seed surfaces are removed.
Zip runs in the isolated runtime from Phase 7 (merged through PR #115) with
Pause/Resume, platform Reset confirmation, Share, test-environment Auto Solve,
the platform rated seed pool with curated-board fallback, the next-step hint
with a pause-aware seven-second cooldown, its guide demonstrations, and offline
package restore; its legacy browser files and its cache-floor branch in the
shared seed pool are removed.
Minesweeper runs in the isolated runtime from Phase 8 (implemented locally on
branch `agent/cartridge-phase8`) with Pause/Resume, Share, test-environment Auto
Solve, the no-Reset control set, seeded Quick Play, Play Seed and pool
reporting, the declared `Flags` leaderboard fact, Daily Challenges and offline
package restore; its legacy browser player, guide, CSS, adapter and browser
registry entries are removed.
Nonograms includes a built-in Color pixel-art pack and Color Quick Play; Color
and Classic results use separate leaderboard boards. Color is beta content
declared in the manifest (`beta` choice and `betaPacks`) and follows the account
beta preference while Nonograms remains a stable game. Classic Quick Play uses
five measured difficulty tiers; Color keeps its older v1 size/difficulty
generator. Daily challenges remain Classic. Every completed game with a leaderboard
declaration posts a result; Sudoku groups its boards by difficulty, Nonograms
groups Classic generated boards by measured difficulty tier (old Classic results
are migrated into tiers; Color boards remain) or by level revision, 2048 groups
runs on its Classic score and Time to 2048 boards and opts out of the 30-day
cooldown so every run and milestone posts while exposing no user-facing seed
code or exact-board replay; Zip groups by measured tier,
Minesweeper groups winning runs by the Easy, Medium, Hard, Extreme, or Genius
calculated difficulty state, and Sokoban groups completed runs by its generated
tier. Results can be times (lower is better) or scores (higher is better); the
shared leaderboard and challenge UI label the unit. Daily challenges use the
platform-owned scheduling and ranking model described above; Sudoku and
Nonograms are in the default rotation, 2048 and Zip are challenge-capable and
available for production selection through the normal game-selection settings,
the beta Minesweeper and Sokoban are included in test mode, X is configured by
an admin (1–2), and the feature is disabled until enabled.
Zip, Minesweeper, and Sokoban are Quick Play-only games: they have no packs or
authoring surface. Zip uses five measured difficulty tiers, varies square, rectangle,
diamond, octagon and L boards, verifies a generated solution proof, and draws
from a pre-generated rated seed pool. Minesweeper uses a first-click-safe seeded
generator, verifies moves and snapshots, and ranks completed runs by time on
five tier boards. Sokoban uses classic push-only rules, five generated
difficulty tiers, a deterministic reverse-chain generator with a legal
forward-solution proof, undo/reset, and active-time tier boards.

## Localization

React Intl loads the selected English or Dutch catalog from the offline shell.
Language is an account preference that syncs through the existing preferences
API. The browser caches it for offline use and remembers the last known list
of enabled locales. Sudoku's, Nonograms' and Zip's built-in pack text, guide content,
hint content and player labels live in their game-owned locale resources;
translated built-in levels use stable puzzle IDs for their text. Nonogram pack
and hint copy (including Color names and technique explanations) moved from the
platform message catalog to `packages/nonograms/locales/` in Phase 5, and the
platform vocabulary gained the `Color` label used by leaderboards and shared
surfaces. Zip's player, board, guide-demo and shape copy moved to
`packages/game-zip/locales/` in Phase 7. Pack-supplied text is displayed as entered.
