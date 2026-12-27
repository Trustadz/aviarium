# Contract decision record: platform-owned strategic hint panel

Status: **approved by the product owner on 2026-12-26 and implemented on branch
`agent/platform-hint-panel` for owner review; it is not merged.** The approval is
limited to the scoped runtime/presentation contract changes described here:
runtime contract and protocol version 3 (`hint` and `hintAction`), the move of
strategic hint panel rendering, positioning, styling, interaction and
accessibility from the isolated runtime to the Aviarium player shell, the related
design-system and bottom-spacing changes, and the versioning/compatibility
strategy below. It does not authorize migrating another game, changing Zip's
next-step hint, changing any game's hint policy, accounting, cooldowns, saves,
seeds or leaderboards, changing the manifest schema, or starting Phase 7. The
authoritative contract text is [cartridge-contract.md](cartridge-contract.md);
the implementation notes and verification record are in
[the platform-owned strategic hint panel](platform-hint-panel.md). This change is
separate from the Phase 5 Nonograms migration, which was merged into `main`
through PR #110 on 2026-12-26.

## Requirement and existing gap

Strategic hints in Sudoku and Nonograms were rendered inside the isolated
runtime as a shared design-system `StrategicHintPanel`. The runtime replaced its
own gameplay header/timer with that panel, keeping the panel inside the iframe.
The platform top bar, notices, pause/overlay presentation and page geometry were
outside the panel's reach. The same panel was therefore styled and positioned
inside the game document, and the platform could not treat it as its own
surface.

The product requirement is the owner-approved platform-owned strategic hint
panel architecture:

- Aviarium renders, positions, sizes and styles the strategic hint panel and
  owns its presentation, navigation chrome, cooldown ring visual, close,
  Escape/focus, accessibility, responsive/200%-text and reader-mode behavior.
- The panel is an overlay above the platform top bar and runtime header, not a
  header replacement inside the runtime. It must not move, resize or cover the
  playable board and controls, and the board and controls must stay interactive.
- Games keep hint generation and solving, technique content and explanations,
  stage count/progression/availability, board highlighting, cooldown durations
  and enforcement, validity/resolution/accounting/persistence, and placement of
  the game-placed `StrategicHintTrigger`.
- The platform must not inspect or manipulate cartridge DOM, and the runtime
  must not render platform DOM. The two sides need an explicit, typed message
  contract for hint state, playable-area geometry and user intents.

## Why the existing contract was insufficient

The runtime contract at version 2, runtime protocol v2 and the shared design
system had no hint message:

- the platform could not learn the panel's title/body, staged progression,
  cooldown snapshot or playable-area boundary;
- the platform could not ask the game to close, navigate revealed stages or
  reveal the next stage, nor let the game refuse a request and return
  authoritative state;
- the panel's CSS and DOM lived in the runtime document, so the host palette,
  reader-mode tokens and responsive layout could not style it consistently, and
  it could not cover or inert the platform top bar;
- making the panel platform-owned requires moving presentation across the
  isolation boundary, which is a change to both sides of the platform–game
  contract, not an implementation detail.

The existing contract also deliberately kept `hint` state inside the game-owned
attempt save. That persistence model is unchanged: the protocol carries
transient presentation and intents; the runtime remains authoritative over
validity, cooldown enforcement, stage bounds, accounting and saved state.

## Approved change

### Ownership split

Game-owned, unchanged:

- hint generation and solving techniques, content and explanations;
- stage count, progression restrictions and stage availability;
- board highlighting and target selection;
- cooldown durations, enforcement, pause-awareness and accounting policy;
- validity/resolution, open/dismissed/evaluation semantics and hint-state
  persistence in the game-owned attempt save;
- placement and rendering of the existing game-placed `StrategicHintTrigger`
  (still inside the runtime and still using the shared design-system trigger).

Platform-owned, new:

- rendering, positioning and sizing of the strategic hint panel;
- styling, typography, theme inheritance from the host player palette,
  animations and reader-mode tokens;
- navigation arrows, stage dots, swipe and keyboard navigation, the circular
  cooldown ring visual and local countdown interpolation;
- close control, Escape/focus behavior, accessibility and responsive/200%-text
  behavior;
- the overlay slot over the platform top bar and runtime header, including
  inert/`aria-hidden` treatment of covered platform chrome.

Zip's next-step hints, the Hints capability value, and every game's hint
accounting/cooldown policy are unaffected.

### Runtime protocol v3 message contract

Contract version 3 and runtime protocol version 3 add two message types over the
existing private `MessageChannel`. The runtime protocol version follows the
package contract version: contract 2 ↔ protocol 2 and contract 3 ↔ protocol 3.

**Runtime → host `hint`** is a validated snapshot of the platform panel's state,
carrying the normal `instanceId`, `attemptId` and `seq` envelope:

- closed: `{ type: 'hint', instanceId, attemptId, seq, open: false }`;
- open: `{ type: 'hint', instanceId, attemptId, seq, open: true, title, body,
  playAreaTop, ...optional staged fields }`.

`title` (required, 1–300 characters) and `body` (required, 1–6000 characters) are
game-localized plain text rendered as text, not markup. `playAreaTop` (required,
0–100000 CSS pixels) is the game-reported top of playable content in the
runtime viewport: Sudoku reports the minimum of its board top and number-pad
top; Nonograms reports its board top. Optional staged fields are `step`,
`revealedStep`, `steps` (integers 1–8; `step` is the viewed stage, `revealedStep`
the highest unlocked stage, `steps` the stage count), `coolingDown`,
`remainingMs`, `durationMs` (the cooldown snapshot), `glowKey` (incremented to
request attention glow on the existing open panel) and `nextShakeKey`
(incremented when the game refuses a forward request so the forward control can
give non-motion feedback). Ephemeral conflict/no-hint/unsolvable messages open
the same panel with title/body/`playAreaTop` only and no staged or cooldown
fields.

**Host → runtime `hintAction`** carries a request id and one intent:

```ts
{ type: 'hintAction', id: string, action: 'close' | 'previous' | 'next' | 'reveal' }
```

The runtime validates stage bounds, cooldown, mode/pause/finished state and
accounting, then returns an authoritative `hint` snapshot. The panel never moves
ahead of returned game state. `reveal` is an intent to unlock the next stage;
the runtime refuses it when the cooldown or stage bounds do not permit and can
increment `nextShakeKey` for feedback.

Validation (strict Zod in `packages/cartridge-runtime/src/protocol.ts`):

- all hint message objects are strict; text, geometry, step counts, cooldown
  durations and feedback keys are bounded; a closed snapshot carries no other
  fields;
- a staged open hint requires `step`, `revealedStep`, `steps` and the full
  cooldown snapshot (`coolingDown`, `remainingMs`, `durationMs`), with
  `step <= revealedStep <= steps`; ephemeral conflict/no-hint snapshots are sent
  without staged or cooldown fields;
- `hint` is accepted only on protocol version 3 and only in `gameplay` or
  `review`; the host's `RuntimeMessageGuard` binds `instanceId`/`attemptId`,
  enforces monotonic `seq` and rejects invalid, stale, duplicate, wrong-instance,
  wrong-attempt and mode-disallowed messages before the platform acts;
- `hintAction` is a validated host message; the runtime client deduplicates
  actions by request id (bounded set) before invoking the game's handler; the
  host only sends actions on protocol 3 in `gameplay` or `review`, and sends
  none to cached protocol-2 packages;
- the package/contract/protocol handshake verifies that the runtime protocol
  version matches the package contract version (2 → 2, 3 → 3).

No-per-tick rule: the runtime emits snapshots only on hint state/content,
open/close, stage/cooldown start or reset, layout change (including rotation,
text scaling and header wrapping), pause/resume, glow and refused-forward-feedback
changes. It does not stream countdown ticks. Between snapshots the platform
interpolates the cooldown ring and accessible label from `remainingMs` and
`durationMs`; the panel is unmounted while hidden (paused/overlay/result) and
the platform presents the refreshed snapshot on resume. The game remains
authoritative: it enforces cooldown and stage bounds, starts/continues cooldowns,
charges accounting and persists hint state when it processes state changes and
intents. The runtime's own trigger cooldown fill continues to tick locally.

### Layout, geometry and interaction

- The panel is mounted by `CartridgePlayer` as an absolute sibling overlay in
  `.cartridge-player` (not inside `.cartridge-stage`, which clips the runtime
  frame). `.cartridge-player` is the positioned ancestor. The host measures the
  top of the platform top bar and the top of the runtime iframe, and computes
  panel top = measured top bar top and bottom = iframe top + `playAreaTop` − 8px
  gap, clamped to a non-negative height. It watches player/topbar/stage/iframe
  resizes and viewport changes.
- The board and controls stay stationary and interactive while the panel is
  open. The platform top bar becomes `inert` and `aria-hidden`; affected
  platform notices are hidden from assistive technology and the actionable
  notice is inert too. The runtime keeps its gameplay header
  `inert`/`aria-hidden`/visibility-hidden while the panel is open, as before.
- Pause, Reset, Share and the result/completion state hide the panel. On resume
  the panel remounts and takes focus again; the runtime does not focus a board
  element while a hint is open. Ordinary close returns focus to the gameplay
  document and the game's Hint trigger.
- Escape works both while focus is in the platform panel (document listener)
  and while focus is in the gameplay document (runtime key handler); it dismisses
  only the hint, never Back. Closing/evaluating/charging semantics remain
  game-owned as before (close/Escape evaluates nothing and adds no correctness
  feedback; the next Hint press evaluates relevance).
- 200% text and short viewports: the panel height follows the available
  playable-area headroom; its content scrolls internally while close and
  navigation remain reachable; the board and controls keep their geometry.
  When the slot is too short for close, copy and navigation to coexist without
  overlap (for example phone landscape at 200% text), the whole panel switches
  to its compact scroll mode: close stays upper-right, navigation remains a
  full-size target below the copy, and nothing is clipped.

### Presentation and design system

- The panel is a non-modal dialog (`role="dialog"`, `aria-modal="false"`) labelled
  by the technique heading and described by the explanation. It has no
  lightbulb; the lightbulb remains on the game-placed trigger. The technique
  title is inline bold, followed by ` – ` and the explanation in normal weight.
  The close control is fixed in the upper-right of the panel.
  Compact previous/next navigation keeps 44px touch targets, centred stage dots
  and the circular forward cooldown ring. Internal content scrolls on short,
  reader or enlarged-text viewports. The theme is inherited from the host
  player's manifest palette; reader mode maps the panel's tokens and removes
  motion/shadow treatments.
- `StrategicHintPanel` is removed from `packages/cartridge-design-system`
  exports and CSS. `StrategicHintTrigger` and its active/cooldown/shake states
  remain, along with the standard platform-label vocabulary needed by cached
  packages. The generic stage label `'Hint, step {step} of {steps}'` is added;
  the old fixed `'Hint, step {step} of 3'` and other panel-only labels remain in
  the vocabulary for cached contract-2 packages and must not be used by new
  panels. `controlsId` remains on the trigger only for old in-iframe panels;
  new runtimes omit it because ARIA IDREFs cannot cross documents.
- Future games that declare strategic hints must use the platform panel
  protocol. Runtimes must not render or style a hint panel; the repository test
  enforces this.

### Bottom spacing and safe areas

- The host `.game-frame:has(> .cartridge-player)` now owns only the device bottom
  safe area: `padding-bottom: max(0px, env(safe-area-inset-bottom))`. The runtime
  `.cds-gameplay-page` owns an 8px inner bottom gap with no `env()` value
  (replacing the old `max(14px, env(...))` / mobile `max(12px, env(...))`).
  This removes the old 16px host + 14/12px runtime double gap while preserving
  safe areas. Horizontal and top padding are otherwise unchanged.

### Versioning and compatibility

- Runtime contract current version: **3**. The host supports contract versions
  **[2, 3]** and protocol versions **[2, 3]**; package format remains **1**.
- Contract 2 ↔ protocol 2 cached packages keep their embedded
  `StrategicHintPanel` and remain playable on the new host: the host negotiates
  protocol 2 from the package's `contractVersion`, sends no `hintAction` and
  does not mount the platform panel. Their old header-replacement presentation
  is unchanged.
- Contract 3 ↔ protocol 3 packages declare `supportedContractVersions: [3]` and
  use the platform panel and protocol 3. Shipped manifests now declare
  `contractVersion: 3` and `supportedContractVersions: [3]`. Sokoban, Sudoku,
  Nonograms and 2048 bump `packageVersion` to 3 for their rebuilt runtime
  packages (their runtimes changed or moved to the current contract); the
  inherited Zip and Minesweeper manifests keep `packageVersion: 1` and update
  only their contract metadata (they do not ship runtime packages yet).
- New packages on an older contract-2 host are rejected before the handshake by
  the host's package compatibility check; if a compatible cached generation is
  available the old host continues to use it, otherwise the game is unavailable
  until the host updates. Deploy the host that supports [2, 3] before or with
  the new packages.
- Manifest schema remains **2**; no manifest fields are added beyond the
  previously approved beta/conditional Quick Play declarations. Package format,
  package generations, cached-generation selection/fallback, saves, hint-state
  persistence, seeds, results, leaderboards, challenges and server APIs are
  unchanged. Packages are self-contained, so removing the current design-system
  panel does not affect cached contract-2 packages that bundle their older
  copy.

## Alternatives considered

- **Keep the panel in the runtime and restyle it.** Rejected: the service worker,
  CSP isolation and opaque-origin sandbox deliberately prevent platform CSS,
  DOM access or positioning across the iframe. The platform top bar cannot be
  covered from inside the runtime, and a duplicated overlay would split state,
  focus and accessibility across documents.
- **Additive negotiation without a contract bump.** For example, add optional
  hint messages or capability flags while keeping contract version 2 and
  negotiate after the handshake. Rejected: the ownership move and two new
  message types are a semantic contract change regardless of whether they are
  optional, and the existing version mechanism already travels with the package
  metadata and protocol. Without a bump, a host could not distinguish a cached
  contract-2 package (embedded panel, protocol 2) from a package expecting the
  platform panel; it would have to probe post-handshake behavior, and an old
  host could launch a new package instead of rejecting it before handshake.
  The explicit contract/protocol bump keeps compatibility deterministic and
  fails closed. Negotiation flags would also add a second versioning mechanism
  without a demonstrated need.
- **Smuggle hint state through existing messages** (`checkpoint`, `status`,
  presentation facts or `init`). Rejected: it mixes transient UI with saves,
  history or lifecycle, lacks strict validation/dedupe for intents, and leaves
  the host→runtime navigation path undefined.
- **Move hint logic into the platform.** Rejected: solving, validity, stage
  bounds, cooldown enforcement, accounting and persistence are game-owned and
  differ between Sudoku (per-stage accounting) and Nonograms (one per requested
  hint). Moving them would create a universal hint engine and break historical
  accounting and saves.
- **Add a generic hint UI description language or plugin system.** Rejected:
  the need is one bounded panel data shape, and a generic framework would
  violate the architecture's simplicity rule.
- **Let each game render its own platform-style panel or add game-id branches.**
  Rejected: it would defeat shared presentation and accessibility ownership and
  violate the dependency boundary. A single platform component consumes the
  typed data.
- **Add manifest fields for hint presentation.** Not needed: hint state is
  transient runtime data, and the existing runtime metadata and
  `contractVersion`/`supportedContractVersions` fields carry compatibility.

## Impact and backwards compatibility

- Cached contract-2 packages remain playable, with their embedded panel and
  protocol 2. Their old panel remains inside the runtime and does not cover the
  top bar; that accepted temporary visual difference disappears when the game
  downloads the contract-3 package.
- New contract-3 packages are rejected by contract-2-only hosts. The service
  worker's existing fallback keeps a compatible cached generation playable when
  a newer package is unavailable, corrupt or incompatible. A host update is
  required for a player who has never cached a compatible package.
- The platform's new overlay does not inspect or manipulate cartridge DOM; the
  runtime reports `playAreaTop` and hint state through the typed protocol.
- No changes to game hint policy, accounting, cooldown behavior, saves, hint
  persistence, seeds, leaderboards, challenges, game settings or server routes.
  Sudoku and Nonograms keep their existing hint behavior through the new
  intents; Zip's next-step hint is untouched. No other game is migrated.

## Validation and enforcement

- `packages/cartridge-runtime/src/protocol.ts` owns the strict `hint` and
  `hintAction` schemas, bounded fields, staged/cooldown invariants and the
  protocol-version list. `package.ts` maps contract versions to protocol
  versions, validates package compatibility and enforces instance/attempt/seq,
  protocol and mode restrictions in `RuntimeMessageGuard`. `client.ts` rejects
  outbound invalid messages, restricts `hint` to gameplay/review, deduplicates
  `hintAction` request ids and exposes `onHintAction`.
- `apps/web/src/cartridge-host.ts` negotiates protocol 2 or 3 from the package
  contract version, rejects mismatched handshakes, forwards validated `hint`
  snapshots and sends `hintAction` only for protocol 3 in gameplay/review.
  `apps/web/src/CartridgePlayer.tsx` mounts/positions the platform panel and owns
  covered-chrome inertness, focus restoration and focus-on-open.
- `apps/web/src/PlatformHintPanel.tsx` and `platform-hint.css` own the panel
  presentation, local cooldown interpolation, navigation/swipe/keyboard, glow,
  shake, reader and reduced-motion behavior.
- `packages/cartridge-design-system` exports only `StrategicHintTrigger` (plus
  the shared header/labels); its panel CSS and export are removed.
- Tests: `packages/cartridge-runtime/src/protocol.test.ts` covers hint schema
  bounds/invariants, protocol/mode rules, contract↔protocol mapping and legacy
  host rejection, plus cached contract-2 compatibility;
  `apps/web/src/cartridge-host.test.ts` covers mixed cached contract-2 and
  current contract-3 package preference/fallback;
  `apps/web/src/platform-hint.test.ts` covers the panel's markup, inline
  title/explanation, navigation, dots, ring, close placement and ephemeral
  messages; `packages/cartridge-design-system/src/header.test.ts` covers the
  trigger and generic stage label; `packages/cartridge-sdk/src/manifest.test.ts`
  and `repository.test.ts` enforce the current contract metadata and that
  runtimes cannot render or style a panel while the platform panel exists.
  Browser coverage for the host-document panel (geometry, top-bar inertness,
  focus/Escape/pause/200% text, board/control stability) is described in
  [verification](testing.md); the final branch results are recorded in
  [the platform-owned strategic hint panel](platform-hint-panel.md).

## Migration and cleanup

- Added the platform panel, protocol v3 schemas/messages, host/client wiring,
  geometry and focus/pause/Escape handling.
- Migrated Sudoku and Nonograms runtimes to report hint snapshots and
  playable-area top, handle `hintAction`, stop rendering/measuring the shared
  panel and remove their panel CSS/ids. Their hint content, accounting, cooldown
  and persistence logic is unchanged.
- Removed `StrategicHintPanel` from the design-system exports/CSS and removed
  panel-only runtime CSS; retained the trigger and the old labels for cached
  packages.
- Updated platform/player CSS for the overlay slot and the host/runtime bottom
  spacing split; removed old runtime panel padding variables.
- Updated the live contract, architecture, testing, new-game, Nonograms and
  design-system docs and added this decision record. Historical phase reports and
  earlier dated verification rounds remain records of the state at their time;
  where their ownership wording is superseded, the live docs point here.
- Future strategic-hint games must use this protocol; do not reintroduce an
  in-runtime panel. Contract-2/protocol-2 host compatibility can be removed in a
  later approved cleanup once cached contract-2 packages no longer need to be
  supported; no removal is part of this change.
