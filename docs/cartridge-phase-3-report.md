# Cartridge migration Phase 3 report

Status: **Phase 3 implementation is complete on branch
`agent/cartridge-phase3` and a pull request is open for product-owner review**.
Phase 4 has not started. The owner's manual Android installed-PWA and desktop
pass was good. A partial iPhone PWA happy-path pass found the result-sheet
overlay regression (fixed below) and accepted the text-input zoom, cold-start
session check and offline indicator behavior; the full PWA-specific iPhone
checklist remains outstanding.

Owner review of the preview requested removal of the preparation previews, a
fix for the Android installed-PWA preparation path, and background consistency
between the game and the platform. A follow-up review found that the
transparent-game experiment exposed the isolated iframe's default white canvas
while leaving the game shell on the Aviarium blue, and also reported Back/Quick
Play navigation failures, a game-menu background regression, borders on the
top-bar buttons, the Library briefly appearing empty after a PWA reload, and
the public test environment serving an old shell. The final review-round fixes
are included in this branch and described below.

The product owner authorized Phase 3 and approved the prepared-level handoff
and the runtime contract/protocol v2 change before implementation. The approval
included the amendment that the internal level-preparation mechanism must be
independent of the user-facing Play Seed and Share capabilities. This phase
therefore uses the approved contract only; it does not add another contract
change or runtime mode. The only new infrastructure is development package
serving, required to keep `npm run dev` working after the legacy path was
removed.

The authoritative scope remains
[the migration specification](cartridge-architecture.md), with the permanent
approval rules in
[the contract governance section](cartridge-contract.md#contract-governance).
The contract now reflects the approved v2 handoff and the current Phase 3
surfaces.

## Authorization and baseline

- The branch is based on `main` at `c70d457` (the Phase 2 merge) and started from
  the latest `main`.
- The required documents were read before implementation: `AGENTS.md`,
  `AGENTS.local.md`, the architecture specification, the cartridge contract,
  the deferred-work record, and the Phase 1 and Phase 2 reports and verification
  records.
- `AGENTS.md` and the architecture/contract documents state the permanent
  governance rule: every addition, removal or semantic change to the
  platform–game contract needs explicit product-owner approval before
  implementation, including optional and backwards-compatible changes. Approval
  of a migration, game, phase or PR does not authorize a contract change. Each
  proposal needs the unmet requirement, why the existing contract is
  insufficient, the proposed change, its compatibility impact and a simpler
  alternative. Contract-preserving implementation needs no separate approval.
- The approved change is documented in
  [the level preparation handoff](cartridge-contract.md#level-preparation-handoff).
  No further contract extension was introduced.

## What Phase 3 delivered

### Approved contract and protocol v2

- Runtime contract version is 2, supported versions are `[2]`, runtime protocol
  version is 2 and the package format stays version 1. Sokoban's package version
  is 2 because its runtime supports the prepared handoff.
- `prepared` is a runtime-to-platform message allowed only in `seed-review`. It
  carries a complete level envelope for platform validation and handoff.
- `seedInput` supports a shared seed `code` or a raw `seed` with a generator
  `version`, plus optional game generation `board` options. Random Quick Play,
  player/Daily seeds, generation options and existing approved level data use
  the same mechanism. Supplied approved level data is used without unnecessary
  regeneration.
- `seed-review` no longer requires `playSeed`; `playSeed` still requires
  `seed-review`. Internal preparation therefore works for Quick Play in a game
  without Play Seed or Share.
- The mode guard rejects `prepared` outside `seed-review`. Seed review remains
  inert for platform saves, results, milestones and new games. No new runtime
  mode was added.

### Sokoban runtime and shared surfaces

- The Sokoban runtime now prepares Quick Play and seed-review levels, emits the
  prepared level, and runs the three guide demos in the isolated guide-demo
  mode. Preparation is headless: no player-visible board preview is rendered.
- The platform owns the Quick Play menu/form, seed-review screen, headless
  preparation host, guide examples, result sheet and leaderboards. Shared controls use the
  platform design system. Game-owned wording and guide feedback come from the
  Sokoban locale resources.
- The platform passes translated label templates through the runtime handshake;
  runtimes substitute their own values. This keeps placeholders such as
  `{row}`, `{column}`, `{mode}` and `{width}` usable in every locale.
- Player-facing labels moved to the game package where they are game-specific;
  platform messages no longer carry those Sokoban strings. Shared generic
  preparation-failure copy is platform-owned.

### Owner review fixes

- **Game-route theme background.** The game menu, game frame and isolated
  runtime share the manifest game surface in light and dark mode; the platform
  app shell also takes the game palette while inside a game route. The Library
  keeps the Aviarium theme. The shared runtime base paints the surface, so the
  embedded game never shows the browser's default white iframe canvas. The
  top-bar action buttons are borderless. The repository and browser tests cover
  the game theme and the transparent stage. The generated game background is
  scoped to the app/game route, not game-themed overlays: the result sheet
  remains translucent, leaving the board and header visible behind its scrim.
- **Navigation and reload.** Back returns immediately. The runtime shutdown
  checkpoint is best-effort and the platform's pending save chain continues
  after the game surface unmounts. Pending opens are cancelled when navigation
  changes, the level cache write no longer blocks opening, and preparation has
  an all-up timeout. The Library waits for local sessions and preferences
  before rendering, and preference updates merge the full stored record. A
  reload therefore does not flash an empty Library, reset the beta setting, or
  present saved games as missing.
- **No preparation preview.** The preparation runtime is clipped, offscreen and
  inert. The seed-review and Quick Play button show their preparing state while
  the runtime prepares the level; no board preview is shown. The guide examples
  remain visible practice boards.
- **Installed-PWA preparation.** The runtime now sends ready before prepared;
  the host buffers any early prepared message until ready is verified, so the
  platform launches only after the handshake. The preparation host has
  prepared and all-up timeouts, and the package loader prefers the current verified
  generation, attempts a bounded update, and falls back to an older compatible
  package when an update is unavailable. These changes target the Android
  installed-PWA “Preparing puzzle…” path. The installed PWA must receive the
  updated shell to pick them up.
- **Test-mode identity.** Servers running with `TEST_ENVIRONMENT=true` serve a
  distinct test manifest, a red “TEST” favicon and Apple touch icon, the
  “Aviarium Test” home-screen name and Apple web-app title, and the test logo
  in the app header and rail. Production keeps the production manifest, icon
  and logo. This makes the preview distinguishable from production when both
  are installed.
- **Test environment refresh.** The server cached the first `index.html` shell
  for its lifetime. After a rebuild, the public test origin could therefore
  serve an old index whose asset hashes no longer existed. The server now
  reloads the index when the file changes. The preview was restarted and the
  public test origin loaded the current shell and game in a fresh browser with
  no console errors. The exact `file:///` security message was not reproduced
  in a fresh browser; an installed PWA or old service worker may still hold the
  previous shell and should be refreshed or cleared.

### Server authority and leaderboard facts

- Runtime-generated levels travel as a top-level `level` on progress writes. The
  server derives the generation descriptor from the supplied level through the
  game definition, validates and resolves the level, and keeps the existing
  server authority for saves and results.
- `POST /api/games/:game/leaderboard-key` returns the server-resolved board key.
  The player page uses it for result standings and leaderboard links instead of
  browser-side board computation.
- Leaderboard results retain presentation facts in
  `leaderboard_results.presentation` (migration
  `040-leaderboard-presentation.sql`). Standings return them and the generic
  platform leaderboard annotations render them; legacy tag adapters remain for
  games not migrated yet.
- Sokoban declares difficulty, width, height, moves, pushes and undo facts.
  Result standings and the full leaderboard board show the declared facts.

### Browser metadata, theme and architecture removal

- The browser game-definition map now contains only the five legacy games.
  Runtime-game scoring and generation metadata and their platform theme CSS are
  generated at build time from the existing game definition and manifest palette;
  this is a platform build step, not a new game obligation.
- Sokoban's isolated runtime package owns its game CSS. The generated platform
  theme CSS replaces the old browser-specific platform theme rules.
- The legacy browser-only Sokoban files are removed:
  `Sokoban.tsx`, `SokobanArt.tsx`, `SokobanBoard.tsx`, `SokobanGuide.tsx`,
  `SokobanSprite.tsx`, `SokobanTerrain.tsx` and `sokoban-web.tsx`.
  `sokoban.css` moved into `packages/game-sokoban/runtime/`.
- The Sokoban browser adapter entry, frozen legacy-file exception, guide-demo
  adapter mapping and platform Sokoban player/guide CSS exceptions are removed.
  The server adapter is the only platform import of the Sokoban game package.
- The repository boundary list and tests now record the shrunken exception set.
  TypeScript checks the runtime `.tsx` files as well as the platform sources.

### Development and offline

- Production packaging and the service-worker cache remain the verified offline
  path. The runtime package and its cache format are unchanged apart from the
  approved contract version.
- Vite development now serves the built cartridge metadata and package files and
  downloads the same verified cache shape through Cache Storage, so the migrated
  game is usable with `npm run dev`. `predev` builds the cartridge packages
  before Vite starts.

## Legacy integration removed

The following confirmation is explicit: Sokoban no longer uses a browser game
implementation, browser adapter, legacy player bridge, legacy seed screen,
legacy guide component, legacy board-key computation or legacy Sokoban platform
CSS. Its gameplay, menu, seed review, headless preparation, guide demos,
result/leaderboard integration and presentation facts are supplied by the
platform and the isolated runtime package.

Other games were not migrated. The platform's generic changes are shared
infrastructure required by the approved migration; game-specific behavior and
the remaining legacy adapters of the other five games were left intact.

Three platform-owned Sokoban references remain by design and are not browser
game code or runtime dependencies:

- the Library featured-announcement entry for Sokoban and its hero styling,
  which is a marketing surface listed for the final cleanup phase;
- the platform game-menu mascot sizing rule for the Sokoban mascot, part of the
  platform-owned menu design used by every game;
- the platform translations for Sokoban server validation errors, because the
  server returns those validation errors for the platform to render.

The final cleanup phase owns removing the marketing and menu-design exception if
the target architecture requires it. They were not part of the approved Phase 3
gameplay migration scope.

## Verification

All required automated checks pass. The full command list and evidence are in
[the Phase 3 verification record](cartridge-phase-3-verification.md). The
browser suite includes the focused Sokoban browser checks, production
cartridge-runtime flows, isolation probes and the pre-existing platform checks.

The automated checks are desktop Chromium against the production build. The
owner's manual preview and device play-testing is the remaining human gate. The
preview server was restarted after the review builds and was verified from a
fresh browser at the public test origin. The public route still depends on the
host-side relay; preview addresses are kept out of committed files.

## Manual play-testing checklist

Use the test-mode preview from the handoff message, not a development server,
and use a phone-sized viewport for at least one pass.

1. **Menu and Quick Play.** Open Sokoban from the Library. Confirm the menu
   uses the shared platform card with Difficulty and the shared menu links.
   Start Easy and Genius runs. Confirm the top bar, Pause/Resume, Reset, Share
   and (in test mode) Auto Solve are platform-owned, the board fits without
   horizontal scrolling, and the game is still Sokoban. Confirm no board
   preview appears while Quick Play prepares; the button shows the preparing
   state and then the game opens.
2. **Quick Play options.** Choose each difficulty, start, and confirm the
   heading and board match the selected difficulty. Use Auto Solve in test mode
   to reach the result sheet.
3. **Seed review.** Open Play a seed. Try an invalid code, a code for another
   game, an unsupported version and invalid board options; each should show its
   localized validation message. Load a valid code, confirm no board preview
   appears and the Start button shows “Preparing puzzle…” while it prepares,
   then “Start puzzle”. Open Board settings and change Difficulty; confirm the
   “Board settings changed” note appears and the button returns to preparing
   before Start puzzle. Start the puzzle and confirm the selected difficulty is
   used. Go back and confirm the seed screen and code remain usable.
4. **Seed replay and Continue.** Use a code from a completed run, replay it,
   complete it, and confirm the result sheet, New game, Back to menu, History
   and Continue behave as before.
5. **Guide demos.** Open How to play. In all three isolated examples, perform
   the push, blocked push and undo. Confirm the feedback, keyboard controls,
   board focus and touch swipe work and that the guide does not scroll the
   platform page accidentally.
6. **Leaderboards.** After a completed run, confirm the result standings appear
   and open the full leaderboard. Find the player's row and confirm the declared
   Difficulty, Width, Height, Moves, Pushes and Undos annotations render. Check
   All records, Play this board and the cooldown behavior when no new result is
   posted.
7. **Result sheet.** Complete a run; confirm the celebration handoff, expanded
   details, primary statistic, New game, Back to menu and Leaderboard actions.
8. **Themes, reader and accessibility.** Check light, dark and e-reader modes,
   reduced motion, keyboard focus order, focus return after dialogs, screen
   reader labels for the board and live region, and the Dutch and English
   locales. Confirm the game menu, game page frame and runtime share the game
   theme in light and dark mode, the Library keeps the Aviarium theme, and
   reader mode keeps its contrast.
9. **Offline on HTTPS.** On an HTTPS deployment, allow the package to install,
   go offline, start Quick Play and the guide, leave and reopen the game, and
   reconnect. On a real installed PWA, repeat after fully terminating the app
   (the owner's device check).
10. **Installed Android PWA.** Update or reload the installed PWA to the
    current shell, ensure the test route is reachable, and start a random Quick
    Play. Confirm it leaves “Preparing puzzle…”, opens the game, and that the
    game menu, game page and runtime use the game theme. Press Back and start
    Quick Play repeatedly. Press Library while Quick Play is preparing and
    confirm the puzzle does not open later. Reload the PWA and confirm saved
    games and the beta-game preference return without interaction. If the test
    route shows the old shell or a security error, clear the installed
    PWA/site data and reload; the test environment serves the current build.
    A test-mode install should use the “Aviarium Test” label and the red TEST
    icon, while production keeps the standard icon. If a runtime never reports
    a prepared level, a localized error should appear instead of an indefinite
    wait.
11. **Development check (optional).** Run `npm run dev` from the worktree and
    confirm the built package loads Sokoban and the guide examples. The
    `predev` step builds the cartridges.

## Limitations

- No real-device pass was run in this VM session. The owner's manual Android
  installed-PWA and desktop pass was good. A partial iPhone PWA happy-path pass
  was good apart from the fixed result-sheet overlay; the full PWA-specific
  iPhone checklist remains outstanding. The automated desktop checks are not a
  substitute for a device review.
- The Android installed-PWA Quick Play hang was not reproduced in the
  development VM. The fix targets the prepared-message ordering, indefinite
  wait, and stale-package update paths and is covered by host/package tests and
  the production/offline browser flows. The owner's Android retest was good;
  the iPhone PWA happy path was good, and the full PWA-specific iPhone pass is
  still outstanding.
- The public HTTPS preview route still depends on the host-side relay. The
  relay was started for verification and a fresh browser loaded the current
  shell; an installed PWA may still hold the previous shell/service worker and
  need to be refreshed or cleared.
- BOOX expectations remain deferred by the owner from the Phase 2 gate.
- The legacy platform shell, the remaining five game adapters and the final
  cleanup/exception removal remain scheduled for later phases. No Phase 4 work
  was started.
