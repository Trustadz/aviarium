# Cartridge data contract (provisional)

Status: **provisional until all six games are verified.** Phase 1 established the
data-only foundation. Phase 2 established the isolated runtime host,
self-contained package format, service-worker package lifecycle, platform
palette consumption and level/pack presentation facts. Phase 3 established the
prepared-level handoff, completed the first full game migration and removed that
game's legacy browser surface. Phase 4 completed the second game migration
(Sudoku) and removed its legacy browser surface without changing the data
contract; it was approved by the product owner on 2026-12-23 and merged into
`main` through PR #108. Phase 5 (Nonograms) was approved by the product owner
and merged into `main` through PR #110 on 2026-12-26. Phase 6 (2048) was
approved and merged into `main` through PR #111 on 2026-12-27. Phases 1–6 are
complete and merged; Phase 7 (Zip) is implemented locally on branch
`agent/cartridge-phase7` and awaits product-owner preview, review and approval.
The separately approved mandatory
How to Play change is implemented at manifest schema version 2. Two further
optional manifest extensions were approved by the product owner on 2026-12-23
for Phase 5 and are implemented: beta declarations for Quick Play choices and
built-in packs, and conditional Quick Play field visibility using the existing
`requires` shape. The approval is limited to those two extensions and is
recorded in
[the beta and conditional Quick Play record](cartridge-contract-proposal-beta-and-conditional-quick-play.md).

Separately from Phase 5, the product owner approved the platform-owned strategic
hint panel architecture and its scoped contract changes on 2026-12-26: runtime
contract and protocol version 3 add the `hint` and `hintAction` messages, and
Aviarium now renders, positions and styles the strategic hint panel over the
platform top bar and runtime header. It was merged into `main` through PR #113;
no other games are migrated, and Zip's next-step hint remains unchanged. The
decision record is
[the platform-owned strategic hint panel record](cartridge-contract-proposal-platform-hint-panel.md)
and the implementation/verification record is
[the platform-owned strategic hint panel](platform-hint-panel.md).

The runtime contract is now version 3, the host supports contract and protocol
versions **[2, 3]**, and package format version 1 and manifest schema version 2
remain unchanged. Cached contract-2 packages keep their embedded hint panel and
protocol 2; contract-3 packages use the platform panel and protocol 3. The
approved final architecture is
[the migration specification](cartridge-architecture.md); deferred obligations
and their responsible phases are recorded in
[cartridge-deferred-work.md](cartridge-deferred-work.md). The executable
[game contract](game-contract.md) remains the shared semantic contract for every
game, including runtime games; its data-only discovery surface is the manifest.
The approved integration path for a new game is the runtime package. The old
executable browser presentation (`WebGame` player, preview, guide-demo,
seed and offline bridges) is temporary for the one inherited game that has not
migrated (Minesweeper) and is not a new-game mechanism. Phase
2's implementation evidence is in [the Phase 2 report](cartridge-phase-2-report.md).
Phase 2 was approved by the product owner on 2026-12-18 and merged into `main`;
Phase 3 was approved and merged into `main`; Phase 4 was approved and merged
through PR #108; Phase 5 was approved and merged through PR #110. Contract changes follow the governance rules below.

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
callbacks, imports, game logic or executable presentation. A migrated game has no
browser game implementation: all of its browser gameplay, preparation, guide
demos and other game-specific computation runs from its runtime package. Sokoban
(Phase 3), Sudoku (Phase 4), Nonograms (Phase 5, merged through PR #110), 2048 (Phase 6, merged through PR
#111) and Zip (Phase 7, implemented locally on branch `agent/cartridge-phase7`)
have no browser game implementation; the remaining inherited game (Minesweeper)
still uses a temporary legacy browser adapter. The server-side
`GameDefinition` remains the shared semantic contract for every game, including
runtime games.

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
- optional conditional Quick Play declarations: per-choice `requires`,
  field-level `requires` for conditional field visibility, and per-choice
  `beta` for beta content; optional manifest `betaPacks` for built-in beta
  packs (see below);
- required structured guide content with optional demo references;
- game-owned localization resource references;
- runtime modes, package/contract versions, entry, workers, styles and declared
  resources.

Fields not needed by a current game are omitted. There is no runtime
self-registration, remote service discovery, marketplace or arbitrary endpoint
description. The platform may read, verify and supply declared package bytes;
it must not evaluate game logic.

### Dependent Quick Play generation options, conditional fields and beta declarations

Quick Play can declare optional, data-only dependencies, conditional fields and
beta content. Per-choice `requires` was approved on 2026-12-22; field-level
`requires` and the beta declarations are the two extensions approved on
2026-12-23, limited exclusively to those two. Each uses the same declarative
style. They contain no expressions, callbacks, custom conditions or
general-purpose rules engine, and a manifest that uses none of them behaves
exactly as before.

**Dependent choices (`fields[].choices[].requires`).** An
`options.quickPlay.fields[].choices[]` entry may carry an optional `requires`
object: a map from another Quick Play field key to the allowed values for that
field. For example, Sudoku's Hard, Extreme and Genius choices declare
`"requires": { "size": [9] }`; Classic (9) permits them and Mini (6) does not.
Nonograms' Extreme and Genius choices declare
`"requires": { "variation": ["classic"] }`, and its `size` field declares the
conditional visibility below.

- a choice is offerable only when every referenced field is active and
  currently has one of the listed values;
- referenced fields must be other fields in the same manifest, and listed
  values must be choices of those fields;
- dependencies must be acyclic, and every choice and the declared defaults must
  have at least one satisfiable assignment;
- a choice without `requires` is available whenever its field is active and the
  choice is not beta-disabled, so existing manifests and older installed
  cartridges are unaffected;
- the platform filters the choices it presents and resolves a previously
  selected value that has become unavailable to the nearest valid lower choice
  in the field's declared order, otherwise to the field's valid default (then
  the first valid choice). It persists the resolved choice with the existing
  per-field Quick Play storage;
- the game remains authoritative. Runtime generation and server-side/save
  validation continue to reject invalid generation combinations; the
  dependency declaration only controls what the platform offers.

**Conditional fields (`fields[].requires`).** A Quick Play field may reuse the
same declaration shape at field level. For example, Nonograms' `size` field
declares `"requires": { "variation": ["color"] }`: Grid size is offered only
while Color is selected. A field is active only while every referenced field is
itself active and currently has one of the listed values. Its semantics are:

- inactive fields and their choices are hidden, and inactive fields are omitted
  from the generation input; their defaults and remembered selections are
  ignored for generation and never satisfy another dependency;
- a multi-choice field filtered down to a single offerable choice is hidden as
  redundant (Nonograms' `variation` is hidden when only Classic is offerable,
  for example while Show beta games is off); a field with no offerable choice is
  hidden;
- defaults must be satisfiable with beta enabled and with beta disabled;
  defaults of inactive fields are ignored for that check;
- `requires` declarations on choices remain subject to the per-choice rules
  above, including when the choice's field is inactive;
- the platform resolves stale selections and remembers a hidden field's last
  choice only as form state; a hidden value is never persisted and never sent
  to generation.

**Beta content (`choices[].beta`, `betaPacks`).** A Quick Play choice may carry
`"beta": true`, and a stable game's manifest may list built-in beta pack IDs in
`betaPacks` (for example Nonograms' Color choice and
`"betaPacks": ["nonograms-color-aviary"]`). These declarations use the existing
account **Show beta games** preference and its test-environment default; they do
not change a game's `beta` status or create a second release-status system.

- while Show beta games is off, the platform omits beta choices and resolves a
  stale or saved beta selection to a valid non-beta choice; a hidden beta field
  is not persisted, and a remembered hidden value is not sent to generation;
- beta packs listed in `betaPacks` are hidden from pack listings and pack
  routes until Show beta games is on;
- beta declarations control what the platform offers and lists. They do not
  delete or reject existing saves, shared seed codes, historical results or
  leaderboard boards: Color seed codes remain accepted regardless of the
  preference, held Painted Aviary pack levels and Color saves remain as before,
  and no per-board leaderboard filtering is added;
- the manifest declaration replaces a browser-only per-game `packIsBeta` hook.

Shared validation and resolution rules:

- `validateCartridgeManifest` rejects self-references, unknown fields, invalid
  values, circular field dependencies, choices that cannot be offered in any
  complete active assignment with beta enabled, and defaults that are
  unsatisfiable with beta enabled or disabled;
- `betaPacks` requires the `packs` capability and unique valid pack IDs, and the
  repository test verifies that every listed ID is a built-in pack of its own
  game;
- the platform filters offered choices and fields, resolves stale or invalid
  selections with the nearest-valid-lower rule, and persists only visible
  selections. Runtime generation and server/save validation remain
  authoritative.

All of these declarations are optional and absent from older manifests. A
platform that does not understand one rejects a manifest containing it rather
than silently offering invalid or beta combinations. The manifest schema was version
1 when the per-choice extension was approved and is version 2 following the
separately approved mandatory How to Play change; the extensions add no version
change. The approved decision records are
[the Quick Play dependency record](cartridge-contract-proposal-quick-play-dependencies.md)
(per-choice `requires`, approved 2026-12-22) and
[the beta and conditional Quick Play record](cartridge-contract-proposal-beta-and-conditional-quick-play.md)
(beta declarations and field-level `requires`, approved 2026-12-23 and limited
exclusively to those two extensions).

## Capabilities

Every manifest declares a `capabilities.mandatory` object. Its current fields
are all literal `true`: `pauseResume`, `testCompletion`, `saveRestore`,
`completionReporting`, `theme` and `sharedControls`.

How to Play is mandatory for every game. Every manifest must contain structured,
localized guide content and the `how-to-play` menu action. For compatibility with
existing deployed runtime packages, including cached contract-2/protocol-2
packages, the `guide` flag
remains in the optional-capability wire object and must be `true`; it is not an
optional feature. Interactive demonstrations remain optional. A manifest with
demos must declare them and provide their implementations; a game without demos
needs no demo components, mappings, placeholders or `guide-demo` runtime mode.

`capabilities.optional` declares the other optional product capabilities:

| Capability | Values | Meaning |
| --- | --- | --- |
| `reset` | boolean | Reset this game's mechanics justify |
| `seedSharing` | boolean | user-facing Share |
| `playSeed` | boolean | user-facing Play Seed; requires the seed-review mode |
| `hints` | `none`, `strategic`, `next-step` | hint mechanic |
| `milestones` | boolean | non-completion celebration |
| `packs` | boolean | authored/built-in packs |
| `readerMode` | boolean | e-reader/reader presentation |
| `leaderboards` | boolean | result boards and annotations |
| `dailyChallenges` | boolean | eligible for platform daily challenges |

Every new game must declare the complete manifest, set all mandatory
capabilities to `true`, set the required `guide` flag to `true`, include guide
content and a `how-to-play` menu action, and support the `gameplay` and `review`
runtime modes and the shared controls. The other optional capabilities are not
required; declare `none`/`false` where the game does not offer them. Supporting
one adds the following requirements:

- `reset` — declare the matching standard Reset control, handle the Reset
  command/confirmation through the platform, preserve the attempt and elapsed
  time, and clear only game input.
- `seedSharing` — declare the matching standard Share control and supply
  game-owned share payloads through the runtime protocol. The platform displays
  and copies the code; it does not interpret its game payload. Games without
  the capability expose no user-facing seed code and no leaderboard exact-board
  replay; their stored seed data and server validation remain internal.
  Challenges deliver the stored level seed
  and generator version through the existing optional level fields so a
  deterministic generator can continue reproducing gameplay without a
  user-facing seed surface.
- `playSeed` — add the `seed-review` runtime mode and `play-seed` menu action,
  accept only a raw seed code, and let the game validate and prepare it. There
  is no board/option editor; sender options are not adopted.
- `hints` — choose `strategic` or `next-step`; `none` otherwise. Sudoku and
  Nonograms use the shared strategic trigger and the platform-owned strategic
  hint panel (runtime protocol v3) and own their solving, content, validity,
  cooldowns, accounting and persistence. Each strategic-hint runtime publishes
  the panel's `hint` snapshot (including `playAreaTop`), handles `hintAction`
  intents and keeps the game-placed `StrategicHintTrigger`; it must not render
  or style a panel. Sudoku counts each newly revealed stage; Nonograms keeps its
  historical one-per-request accounting, with an eight-second cooldown on each
  newly revealed stage, a pause-aware cooldown and persisted hint state. Zip
  retains its simpler next-step hint, which is unaffected by the panel change.
  Do not add hints to games that have none.
- `milestones` — send milestone messages for the platform celebration without
  completing the run or opening the result sheet.
- `packs` — declare `packs` capability and menu action and provide verified
  pack content. Pack schemas, `verify` and `materialize` are required even when
  the game has no packs. A stable game's beta built-in packs are listed in the
  optional `betaPacks` field (see the Quick Play beta declarations above).
- `readerMode` — supply reader/e-reader presentation and keep required
  information available without color or motion.
- `leaderboards` — supply the optional `GameDefinition.leaderboard`
  interpretation, result-sheet data and `leaderboards` menu action.
- `dailyChallenges` — requires `leaderboards`, `generation` and a comparable
  result; the platform owns the challenge scheduler. Do not add a per-game
  challenge route.

Validation keeps declarations consistent. For example, the standard Reset
control must match the Reset capability, Share must match seed sharing,
Play Seed requires the `seed-review` mode, and every declared menu action must be
supported by the matching capability. The optional `history` menu action
declares the platform History destination for a runtime game; omitting it
removes that destination without a game-id branch. `seed-review` is internal
level preparation and may be declared without Play Seed or Share.
`dailyChallenges` requires `leaderboards`. Guide content and the `how-to-play`
action are mandatory; the `guide` capability flag must be true. The `guide-demo`
runtime mode is present
exactly when guide sections declare demonstrations; it is not required for
written-only guides. The approved decision record is
[the mandatory How to Play record](cartridge-contract-proposal-mandatory-how-to-play.md).

The approved target matrix is encoded in the shipped manifests and tested:
Sudoku, Nonograms, Sokoban and Zip support Reset; Minesweeper and 2048 do not.
2048 declares no Share or Play Seed. Hints are strategic for Sudoku and
Nonograms, next-step for Zip, and absent elsewhere. All six declare test
completion, reader-mode support and the mandatory How to Play content and menu
action. Player migration phases must make the
runtime/player behavior match these declarations. Phase 1 did not change the
players; Phase 2 implemented Sokoban's runtime gameplay shell, Phase 3
completed its migration, Phase 4 completed Sudoku's, Phase 5 completed
Nonograms', Phase 6 completed 2048's (merged through PR #111) and Phase 7
completed Zip's locally on branch `agent/cartridge-phase7`. The platform-owned
strategic hint panel change merged through PR #113 updates Sudoku's and
Nonograms' hint presentation without migrating another game. The remaining
inherited game follows in Phase 8. New games use the runtime
path regardless of this existing-game matrix.

## Standard controls and runtime modes

The fixed standard control declaration is `back`, `autoSolve`, `reset`, `share`
and `pauseResume`. The shared design system provides the game-placed strategic
hint trigger: lightbulb, `Hint` label, active/open state, closed-panel
non-numeric cooldown fill and short shake feedback. The platform owns and renders
the strategic hint panel itself in `apps/web/src/PlatformHintPanel.tsx` with
`platform-hint.css`, mounted by `apps/web/src/CartridgePlayer.tsx`. The panel
shows the game's technique title (inline bold) followed by ` – ` and the
explanation (normal weight), a fixed upper-right close, compact previous/next
arrows with centred stage dots and a circular forward cooldown ring, and no
panel lightbulb. Hints never include an action button that applies the deduction
or solves the cell; the player makes the move themselves. This removed the
former optional final action on 2026-12-24 by explicit owner instruction.

While a hint is open, player moves (correct, incorrect, unrelated, notes or
undo/redo) never close, replace or change it; the original deduction, stage,
progression, content and highlights are preserved, pressing Hint only highlights
the existing panel, and moves never start or reset the cooldown. Close/Escape
dismiss the panel without evaluating or charging it and without correctness
feedback; the previous deduction stays stored. On the next Hint press the game
evaluates it against the current board: if still relevant, including partially
applied deductions, it reopens immediately at the previous stage without charge
or cooldown reset; if fully applied or no longer relevant, the game clears it and
requests a new hint, respecting any remaining cooldown. Reset and puzzle
completion (including Auto Solve) clear the hint. Cooldowns are triggered only by
requesting a hint or revealing new information, never by applying a deduction.
Persistence keeps the original hint identity, progression, open/dismissed state
and cooldown; restore preserves it regardless of later board changes and
evaluation happens at the next Hint press. Historical saves without hint state
restore no invented hint. Conflict/no-hint/unsolvable messages are not
deductions: they are not persisted, charged or cooled down, but while open they
also stay unchanged under moves until closed. Validity and resolution stay
game-owned; there is no universal hint-resolution engine.

Arrows have no separate backgrounds/borders and are hidden without shifting
layout at the ends. There is no carousel, neighbouring preview, padlock or swipe
resistance/bounce. Simple horizontal swipes, previous and keyboard left/right
revisit already-revealed stages; only the forward arrow can unlock a new revealed
stage. The panel has no visible numeric countdown, drag handle or hints-used
counter, and Close/Escape dismiss only the panel. The panel is a non-modal
overlay over the platform top bar and runtime header: it never moves, resizes or
covers the board or gameplay controls, which stay interactive; the top bar and
covered notices become inert/`aria-hidden` and the runtime header remains
`inert`/`aria-hidden`/visibility-hidden. Its content scrolls internally on short,
reader or enlarged-text viewports. Pause, Reset, Share and the result state hide
the panel; resume remounts and refocuses it. Focus moves to the panel on open and
returns to the gameplay document/trigger on ordinary close; Escape dismisses
only the hint from either focus location. The panel inherits the host player's
manifest theme and maps reader-mode tokens; reduced motion removes its
animations.

Games own the solving logic, explanations, hint identity, stage content and
highlighting, validation, revealed/viewed/open state, stage counts, configurable
per-stage cooldown durations/policy, accounting and persistence of hint state in
their attempt saves. Sudoku and Nonograms use the platform panel (merged through
PR #113). Sudoku counts each newly revealed stage; Nonograms preserves its
historical one-per-request accounting and cooldown policy. Zip keeps its
game-owned next-step hint and pause-aware seven-second cooldown in its Phase 7
runtime. The runtime-side protocol,
ownership split and compatibility rules are in
[Runtime protocol summary](#runtime-protocol-summary) and
[the platform-owned strategic hint panel record](cartridge-contract-proposal-platform-hint-panel.md);
implementation and verification detail is in
[the platform-owned strategic hint panel](platform-hint-panel.md).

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

Runtime protocol version 2 added one runtime-to-platform message, `prepared`,
allowed only in `seed-review`. The host now supports contract versions **[2, 3]**
and protocol versions **[2, 3]**; the package format remains version 1.
`seedInput` carries either a player seed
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

## Runtime protocol summary

The manifest and `GameDefinition` are the static, build/server-side contract. A
live runtime now uses runtime protocol **v3** over a private `MessageChannel`;
the host accepts protocol versions **[2, 3]**, and the protocol version travels
with the package contract version (contract 2 ↔ protocol 2, contract 3 ↔
protocol 3). The host validates every message, binds runtime messages to the
runtime instance and attempt, enforces mode and protocol restrictions and
rejects invalid, stale or duplicated messages. The exact schemas live in
[protocol.ts](../packages/cartridge-runtime/src/protocol.ts); the summary below
records the direction and purpose of each message.

| Direction | Message | When and purpose |
| --- | --- | --- |
| runtime → host | `hello` | Before the private-channel handshake; package, protocol, contract and supported-mode identity. |
| host → runtime | `init` | Once at startup: mode, game, level/pack, optional restored save, preferences/play options, reader/reduced-motion/theme/locales/labels, declared resources and workers, capabilities/controls, test/challenge/replay/allow-new-game, best times/scores, `seedInput` for seed review and a guide demo id where applicable. |
| host → runtime | `command` | Platform-owned actions: `pause`, `resume`, `suspend`, `reset`, `testComplete`, `requestShare`, `checkpoint`, `newGame`, `shutdown`. The host applies mode and confirmation rules. |
| host → runtime | `settings` | Changed preferences, reader/reduced-motion state, theme mode or locale. |
| host → runtime | `hintAction` | Protocol v3 only, in `gameplay`/`review`: validated user intent for the platform hint panel (`close`, `previous`, `next` or `reveal`) with a request id. The runtime deduplicates ids, enforces stage/cooldown/mode rules and answers with authoritative `hint` state. |
| host → runtime | `ack` | Acknowledges a checkpoint; the host stores the game-owned save data. |
| runtime → host | `ready` | After `init`, with package/protocol/capability/control identity. |
| runtime → host | `status` | When available controls or completion state change, so the platform top bar stays accurate. |
| runtime → host | `checkpoint` | Game-owned save data, including the required attempt header, optional presentation facts and completion flag; on regular changes, checkpoints, pause/leave and completion. The host persists it and acknowledges. |
| runtime → host | `result` | After a finished run; primary result data, optional title/metrics, celebration/ranking flags and the new-game hint for the platform result sheet. |
| runtime → host | `milestone` | When a non-completion celebration is requested; it does not complete the run. |
| runtime → host | `share` | When Share is supported and requested, with the game-owned share payload for the platform sheet. |
| runtime → host | `prepared` | Only in `seed-review`; the prepared level envelope for the platform to validate and hand to gameplay or review. It does not create an attempt or save. |
| runtime → host | `hint` | Protocol v3 only, in `gameplay`/`review`: the platform hint panel snapshot (`open: false`, or `open: true` with bounded `title`/`body`, `playAreaTop` and optional staged/cooldown/feedback fields). Sent on state, layout, pause, glow and refused-forward changes, not per tick. |
| runtime → host | `controlRequest` | When the game requests a platform-owned standard action: `back`, `reset`, `pause`, `resume`, `share` or `newGame`. It does not bypass platform confirmation. |
| runtime → host | `newGame` | When the runtime asks for a new attempt, with a level and optional play options. |
| runtime → host | `error` / `closed` | Report a runtime failure, then signal final teardown. |

Every checkpoint attempt carries the required attempt header, including
`elapsedMs` active gameplay time. Timer visibility (where the game offers it) and
whether the primary score is elapsed time are separate choices; neither may stop
or suppress the recording. See the [game contract](game-contract.md#attempts-active-time-and-runtime-boundary).

State-changing messages are accepted only in `gameplay`; `seed-review` may only
prepare a level. The runtime receives no platform DOM, storage, cookies or
general-purpose fetch, and only the resources and worker sources declared by its
current package. Timer and score values stay local to the runtime; the platform
receives them in checkpoints and result data, not as per-tick messages.

The strategic hint panel transfer is protocol v3 and is allowed only in
`gameplay` and `review`; `seed-review` and `guide-demo` never send or receive
hint state or actions. The runtime sends a `hint` snapshot (`open: false`, or
`open: true` with bounded `title`/`body`, `playAreaTop` and optional staged
fields `step`, `revealedStep`, `steps`, `coolingDown`, `remainingMs`,
`durationMs`, `glowKey` and `nextShakeKey`). A staged hint requires
`revealedStep`, `steps` and the full cooldown snapshot with
`step <= revealedStep <= steps`; ephemeral conflict/no-hint messages omit them.
The platform asks for `close`, `previous`, `next` or `reveal` with a
deduplicated request id; the game enforces stage bounds, cooldown, mode/pause
state and accounting and returns the next authoritative snapshot. The panel
never advances ahead of game state. Snapshots are emitted on state, stage,
layout, pause, glow and refused-forward changes, not on a timer; the platform
interpolates the ring and accessible label locally and unmounts the panel while
hidden. `playAreaTop` is the runtime-viewport CSS-pixel top of playable content;
the host positions the panel from the measured top bar top to
`iframe top + playAreaTop - 8px`. The full validation, ownership and
compatibility rules are in
[the decision record](cartridge-contract-proposal-platform-hint-panel.md) and
[the platform-owned strategic hint panel](platform-hint-panel.md).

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
bundled into its runtime package from Phase 3, Sudoku's from Phase 4,
Nonograms' from Phase 5, 2048's from Phase 6 and Zip's from Phase 7, while the
platform theme CSS for runtime games is generated from the manifest palette.
The remaining inherited legacy game keeps its browser CSS until Phase 8.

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
components use platform labels; truly game-specific labels stay game-owned. The
shared platform vocabulary includes `Classic`, `Color` (used by leaderboards
and shared surfaces for Color Nonograms) and `Grid size`; game-specific labels
such as `Colors` or line naming stay in game locale resources.

Guide content is required structured data: at least one section with localized
titles and paragraphs, and an optional demo id per section. Written instructions
are platform-rendered from the manifest and its localization resources, including
offline, without starting a runtime. Interactive demonstrations are optional. The
manifest declares the demo ids only when the game provides demonstrations; every
demo reference must be declared, every declared demo must be referenced, and a
game with demos needs the `guide-demo` runtime mode and its game-owned
implementation. Games without demos need no demo components, mappings,
placeholders or `guide-demo` mode. Legacy browser adapters export matching guide
components only for games that still use the legacy path; runtime games provide
their demo content in the runtime package. The repository test compares declared
demos with the runtime/adapter implementation when demos are declared. Guide
demos are not a general tutorial programming framework. Sokoban runs its guide
demos in the isolated guide-demo mode from Phase 3, Sudoku from Phase 4,
Nonograms from Phase 5, 2048 from Phase 6 and Zip from Phase 7. The remaining
inherited legacy game continues to use its browser guide-demo components until
Phase 8.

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
fetched from same-origin URLs. Sokoban is packaged this way from Phase 3,
Sudoku from Phase 4, Nonograms from Phase 5 and 2048 from Phase 6; the other two
games remain on legacy source entries until their phases.

Shipped manifests declare manifest schema version 2, runtime contract version
**3** and `supportedContractVersions: [3]`. The current host supports runtime
contract versions **[2, 3]** and protocol versions **[2, 3]**. Package format
version 1 remains unchanged. Cached contract-2 packages keep protocol 2 and
their embedded hint panel and remain playable on the current host; a current
contract-3 package declares only version 3, so an older contract-2-only host
rejects it before handshake (see
[the decision record](cartridge-contract-proposal-platform-hint-panel.md)).
Runtime packages do not embed the manifest, so earlier manifest schema changes
did not invalidate cached packages.

Sokoban's, Sudoku's, Nonograms' and 2048's package versions are **3**: their
rebuilt runtime packages use the contract-3 platform hint protocol (2048 and
Sokoban have no strategic hint UI but are rebuilt under the current runtime
contract; Sudoku and Nonograms use the platform panel). Package versions were 2
for the prepared-level handoff before this change. The inherited Zip and
Minesweeper manifests update their contract metadata to 3 / [3] but keep
`packageVersion: 1` because they do not ship runtime packages yet. Package
versions, package generations and the host's preferred/fallback cache selection
are otherwise unchanged: an older compatible cached generation stays usable when
a newer package is unavailable, interrupted or corrupt.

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
stale and out-of-order messages. The host rejects state changes outside gameplay,
control requests that the mode does not allow, and hint messages or actions
outside protocol 3 or gameplay/review. The host selects the expected protocol
from the package contract version (contract 2 → protocol 2, contract 3 →
protocol 3) and rejects a mismatched handshake; it never sends `hintAction` to a
protocol-2 runtime. The runtime never obtains the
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
Cached contract-2 packages therefore keep their embedded hint panel and remain
playable while contract-3 packages use the platform panel; deploy the host that
supports contract versions [2, 3] before or with the new packages.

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
`Hints used` fact. Nonograms supplies a `gridSize` text token (for example
`5x5`; the presentation-fact grammar disallows a multiplication sign and
spaces) and, for Color levels, a `colors` number. It adds no completion facts
because the legacy game had no leaderboard hint annotation; its result-sheet
`Hints used` metric remains runtime-supplied. Nonograms also attaches the same
level facts to locally prepared runtime levels through the existing
`GameLevel.presentation` field, so offline History and Continue surfaces show
them before server sync. Frozen generated levels keep their stored titles
(`Random puzzle` for v1 Classic; new v2 Classic levels use `Classic`). Game
phases own the fact keys they declare in their manifests.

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

The server registry and the legacy browser registry are built by joining the
generated manifest registry to explicit executable adapter maps. Runtime browser
games are composed directly from their generated manifests and packages:

- `apps/server/src/cartridge-adapters.ts` + `game-registry.ts`; Sokoban's,
  Sudoku's, Nonograms' and 2048's game packages are still imported by the server
  adapter for validation and generation.
- `apps/web/src/cartridge-definitions.ts` + `game-definitions.ts` for the two
  inherited games whose browser adapters have not migrated yet (Zip and
  Minesweeper). Sokoban, Sudoku, Nonograms and 2048 are absent from this legacy
  map; the registry composes them from their manifests and runtimes. A new
  runtime game must not add an entry here.
- `apps/web/src/registry.ts` composes runtime-game metadata and the remaining
  legacy presentations. A new runtime game does not add a legacy adapter there.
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
game runtime entry lives inside its game package and imports only permitted
framework libraries, game-agnostic shared packages and its own game code; it is
game UI, not a platform bridge.

Adding a game does not require a platform game-id branch. The approved form for
a new game requires a manifest, locale resources, a server `GameDefinition`, a
self-contained runtime entry under `packages/<game>/runtime/`, and the
corresponding server-adapter/generated-registration entries. Run
`npm run cartridges:generate` only after all required files, assets and server
adapter registration exist; never hand-edit the generated registration. It does
not require or permit a legacy browser adapter. Only the one inherited game
whose non-gameplay surface has not migrated still has entries in the transitional
legacy web maps; Sokoban, Sudoku, Nonograms, 2048 and Zip have none. A new game must not add entries to
`apps/web/src/cartridge-definitions.ts`, the legacy adapter map in
`apps/web/src/registry.ts`, or `apps/web/game-assets.ts`. The boundary test
rejects a platform module that imports a game package or game UI outside the
declared adapters.

## Automated enforcement

The migration adds these checks:

- **Generation and validation:** `npm run cartridges:check` runs
  `scripts/generate-cartridges.ts`; the build, unit tests and repository test
  fail if the generated registry is stale, a manifest is invalid, a referenced
  asset is missing, a capability contradicts a control/mode/menu declaration,
  a locale key is missing, a source key is raw, guide content, the
  `how-to-play` action or the required true `guide` flag is missing, a
  `guide-demo` declaration does not match the demo references, or a version is
  incompatible.
- **Registry validation:** duplicate ids/orders, duplicate options/resources,
  invalid defaults, unknown/duplicate guide demos, unsupported capability
  fields, invalid/cyclic/unsatisfiable Quick Play dependencies (per-choice and
  field-level), invalid beta declarations and inconsistent defaults (including
  defaults unsatisfiable with beta off) fail closed.
- **Beta and conditional Quick Play:** `manifest.test.ts` rejects invalid beta
  values, duplicate or invalid `betaPacks`, `betaPacks` without the `packs`
  capability, unknown/invalid/self/cyclic field `requires`, choices that cannot
  be offered and defaults unsatisfiable with beta on or off.
  `quick-play-options.test.ts` covers beta filtering, conditional field
  activation and omission, one-offerable-choice hiding, nearest-valid-lower
  resolution, stale selections and hidden-field handling. The repository test
  verifies that every `betaPacks` ID is a built-in pack of its own game and that
  Nonograms remains stable (`beta` absent) while declaring its beta Color
  choice and Painted Aviary pack. The Phase 5 browser verification covers the
  rendered behaviour.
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
  mode and command restrictions, invalid messages, package compatibility,
  contract↔protocol mapping and the strict `hint`/`hintAction` contracts
  (bounded fields, staged/cooldown invariants, protocol-3 and gameplay/review
  restrictions, and rejection of contract-3 packages by a contract-2-only
  host); host tests cover integrity verification, current-package preference,
  cached contract-2/current contract-3 fallback and rejection of incompatible
  or missing packages; the build refuses unsafe inline script content and
  non-self-contained entries. The boundary checker separately classifies
  runtime UI, allowing framework libraries but rejecting platform/legacy-UI
  imports and game-logic-to-UI imports.
- **Platform-owned strategic hint panel:** `apps/web/src/platform-hint.test.ts`
  covers the platform panel's inline bold title / ` – ` / normal-weight body,
  upper-right close, revealed-stage navigation, hidden end arrows, stage dots,
  cooldown ring, accessible stage labels and ephemeral messages.
  `packages/cartridge-design-system/src/header.test.ts` covers the retained
  trigger and generic `'Hint, step {step} of {steps}'` label.
  `packages/cartridge-sdk/src/repository.test.ts` enforces that runtime
  packages cannot render or style a hint panel, that strategic-hint runtimes
  publish `client.hint(...)` with `playAreaTop` and handle `hintAction`, and
  that `CartridgePlayer`/`PlatformHintPanel`/`platform-hint.css` exist in the
  platform. The Sudoku smoke, `tests/smoke.mjs` and the localization smoke
  exercise the host-document panel: geometry over the top bar and runtime
  header, inert/`aria-hidden` covered chrome, focus on open and resume, Escape
  only dismissing the hint, pause/resume hiding and remounting, 200% text,
  reader/reduced-motion behavior, accounting and board/control stability; the
  Nonograms smoke carries the same host-panel coverage with Nonogram content and
  policy. Focused browser coverage and expected commands are in
  [verification](testing.md); final branch results are in
  [the platform-owned strategic hint panel](platform-hint-panel.md).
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
  validation, the platform-owned strategic hint panel through its stages and
  independent cooldowns (host-document panel, top-bar/header coverage and
  inertness, focus, Escape, pause/resume, 200% text, reduced motion and reader
  mode, board/control stability), dismiss/reopen and unrelated-move behavior,
  frozen open hints under correct/incorrect/unrelated moves and undo, explicit
  close and evaluation-on-reopen (reopen still-relevant/partially applied; new
  hint when fully applied or no longer relevant, respecting cooldown),
  persistence across full close/offline resume, feedback, accounting and both
  number-pad layouts; Share code replay, Auto Solve, the result sheet and pack
  progression.
- **Nonograms migration:** the Nonograms smoke and unit suites cover the runtime
  package, worker generation, seed review and historical seed codes, pack
  progression, strategic hints with Nonogram accounting and cooldown policy,
  frozen open hints under partial/complete/wrong/unrelated moves and undo,
  explicit close without evaluation or feedback, reopen of still-relevant or
  partially applied deductions, new hint requests for fully applied or
  no-longer-relevant deductions respecting the cooldown, reset/completion
  clearing, hint-state persistence, Pause/Resume, Reset, Share, result and
  leaderboard
  presentation, conditional Quick Play fields and beta content, Game settings,
  localization, offline package playback and the legacy Nonogram download-cache
  migration. The platform hint panel branch updates this suite to locate the
  panel in the host document and to cover top-bar inertness, focus/Escape/pause,
  200% text and short-viewport behavior while keeping the Nonogram accounting,
  cooldown, frozen-open and persistence assertions. Phase 5 was merged into
  `main` through PR #110; the
  [Phase 5 verification record](cartridge-phase-5-verification.md) is the
  historical record of that branch's verification.
- **2048 migration:** the 2048 smoke and unit suites cover the runtime package,
  seed-free preparation, deterministic generation, historical saves, keyboard
  and touch input, tile movement and merge animation, Pause/Resume, Auto Solve,
  the completed inactive board, the milestone celebration and continued play,
  score and time leaderboards without seed codes or exact-board replay, the
  removed 2048 History destination, current-release light/dark game surfaces,
  Daily Challenges, presentation facts, result-sheet actions, offline restore
  and the legacy integration removal.
- **Development packages:** `apps/web/vite.config.ts` serves the built packages
  and verified metadata in Vite development, and the same client verifies them
  through Cache Storage before a runtime starts.

The Phase 2 browser checks are desktop Chromium against the production build.
The mandatory Android/iOS installed-PWA real-device gate was owner-confirmed
before Phase 2 approval. Phases 3–6 used the same production build and browser
suite; owner manual preview and device playtesting remain the human gate and are
not claimed by the automated checks here. Phase 5 was merged into `main` through
PR #110 on 2026-12-26 and Phase 6 was merged through PR #111 on 2026-12-27; their
reports and [Phase 5 verification](cartridge-phase-5-verification.md) /
[Phase 6 verification](cartridge-phase-6-verification.md) records remain the
historical records of those branches. The platform-owned strategic hint panel
change was merged into `main` through PR #113; its verification record is
[the platform-owned strategic hint panel](platform-hint-panel.md). Phase 7 (Zip)
is implemented locally on branch `agent/cartridge-phase7` and awaits
product-owner preview, review and approval; see the
[Phase 7 report](cartridge-phase-7-report.md) and
[Phase 7 verification](cartridge-phase-7-verification.md).
