# Aviarium platform-owned strategic hint panel

Status: approved by the product owner and merged into `main` through PR #113,
based on `main` at `b738024` (Phase 6 merged through PR #111). The product owner
approved the platform-owned hint panel architecture and its scoped
runtime/presentation contract changes on 2026-12-26. The approved contract
decision is recorded in
[the platform hint contract record](cartridge-contract-proposal-platform-hint-panel.md).
Phase 7 (Zip) was implemented later and merged through PR #115 on 2026-12-27;
Zip keeps its game-owned next-step hint. Phase 8 (Minesweeper) is implemented
locally on branch `agent/cartridge-phase8`; Minesweeper declares no hints.

## Summary

Aviarium now owns and renders the strategic hint panel for Sudoku and Nonograms
from the player host. The game runtimes keep hint generation, techniques,
content, progression, validity, cooldown enforcement, accounting, persistence
and board highlighting. The platform renders/positions/styles the panel,
overlays the gameplay top bar and runtime header, owns navigation, cooldown
visualisation, dismissal, focus/accessibility and responsive behaviour, and
sends only close/navigation intents back to the game. The game remains the
single authority over hint state.

The panel was already shared as a design-system component rendered inside each
cartridge. That could not satisfy the new requirements: a runtime-rendered panel
cannot cover the platform top bar, cannot own its position independently of the
game layout, and duplicated panel markup/CSS in every cartridge. The change
moves that presentation to Aviarium and introduces the typed runtime protocol v3
hint contract. Zip's next-step hints are unaffected; at that approval no other
game was migrated. Phase 7 later migrated Zip without moving its next-step hint
to the strategic panel, and Phase 8 migrated Minesweeper, which declares no hints.

## Ownership

| Aviarium owns | Games own |
| --- | --- |
| Rendering, positioning and sizing the panel | Hint generation, techniques, content and explanations |
| Styling, typography, theme application and animations | Stage count, progression and availability |
| Previous/next navigation, progression dots, swipe/keyboard navigation | Board highlighting |
| Cooldown ring visualisation | Cooldown durations, enforcement and pause/resume |
| Close/Escape, focus, accessibility and responsive behaviour | Hint validity, resolution, accounting and persistence |
| The overlay slot over the platform top bar and runtime header | Placement and rendering of the existing Hint trigger |
| Receiving validated hint snapshots and calculating available space | Reporting where playable content begins (`playAreaTop`) |

The game-placed `StrategicHintTrigger` remains in the gameplay controls row. It
keeps its existing states, cooldown fill and lightbulb; the panel itself has no
lightbulb. Aviarium owns the panel only, not a universal hint engine or a generic
overlay framework.

## Runtime contract v3

Runtime protocol v3 and runtime contract v3 add two strict, versioned, data-only
messages (see `packages/cartridge-runtime/src/protocol.ts`):

- **runtime → host `hint`** — either `open: false` or an open snapshot with
  bounded plain-text `title` and `body`, `playAreaTop` in runtime-viewport CSS
  pixels, and optional staged fields `step`, `revealedStep`, `steps`,
  `coolingDown`, `remainingMs`, `durationMs`, `glowKey` and `nextShakeKey`.
  Staged hints must carry a valid revealed progression and cooldown snapshot;
  transient conflict/no-hint/unsolvable messages omit stage fields.
- **host → runtime `hintAction`** — a request id and one of `close`,
  `previous`, `next` or `reveal`. The runtime validates stage bounds, cooldown
  and mode, updates its own state/persistence, and publishes updated `hint`
  state. A refused reveal emits `nextShakeKey` so the platform can give shuffle
  feedback.

The message guard binds instance, attempt, monotonic sequence and mode (`hint`
is accepted only in gameplay/review and only on protocol 3). The runtime client
deduplicates action ids. No fields were added to existing strict messages. No
per-tick cooldown messages are sent: the runtime publishes snapshots after
layout settles (`requestAnimationFrame`) on state/layout/pause/glow changes, and
the platform interpolates the ring/label locally. The game remains authoritative
when a reveal action arrives near cooldown expiry.

`playAreaTop` is the top of playable content in the runtime viewport: Sudoku
uses the topmost of the board and number-pad; Nonograms uses the board top. The
platform measures its own top bar, stage and iframe and calculates:

```
panelTop    = topbar.top - player.top
panelBottom = iframe.top - player.top + playAreaTop - 8px
panelHeight = panelBottom - panelTop
```

The panel is an absolutely positioned sibling overlay in `.cartridge-player`,
not inside the clipped `.cartridge-stage`. The board and gameplay controls stay
in place and interactive; the runtime keeps its header's layout box while
hiding it.

## Compatibility and versioning

- Current runtime contract and protocol are **3**. The host supports contract
  versions **[2, 3]** and protocol versions **[2, 3]**, mapped one-to-one
  (contract 2 ↔ protocol 2, contract 3 ↔ protocol 3).
- Cached contract-2 packages (including pre-change Sudoku, Nonograms and
  Sokoban generations) remain compatible with the new host. They keep their
  embedded in-runtime panel and speak protocol 2; the new host stays passive
  because those packages never send `hint`.
- New packages declare contract 3 and `supportedContractVersions: [3]` and use
  protocol 3. An old contract-2 host rejects them at package compatibility
  before handshake and can fall back to a previously cached compatible
  generation; the host never runs a protocol-3 package without the platform
  panel.
- Package format stays 1; manifest schema stays 2; no new manifest fields are
  introduced. Shipped manifests declare contract 3 / supported `[3]`. Packages
  for Sokoban, Sudoku, Nonograms and 2048 are version 3 (rebuilt under contract
  3; only Sudoku and Nonograms expose strategic hints). Zip's and Minesweeper's
  runtime packages are version 2 from Phases 7 and 8. The Phase 6 (2048)
  migration merged through PR #111 is included in the base; 2048 has no strategic
  hint UI and its behaviour, saves and seeds are unchanged.
- Game saves, hint-state formats, seeds, generators, rulesets and history are
  unchanged. No hint state moved into the platform.

Compatibility coverage is in `packages/cartridge-runtime/src/protocol.test.ts`
(contract/protocol compatibility and mapping, hint schema/guard rules) and
`apps/web/src/cartridge-host.test.ts` (a cached contract-2 generation fallback
alongside a current contract-3 package). A live old-generation browser fixture
is not checked into the repository.

## Presentation and layout

- The panel extends over the top bar and runtime header when open. The top bar
  (and covered notices) become `inert` and `aria-hidden`; the runtime header is
  already `inert`, `aria-hidden` and `visibility:hidden` while the hint is open.
  The board and controls are not inert and remain usable.
- The technique title and explanation read as one inline sentence: bold title,
  en dash, normal-weight explanation. The close control is fixed in the upper
  right. The panel has no lightbulb or apply/solve button. Bottom navigation is
  compact while keeping 44px touch targets, progression dots and the cooldown
  ring.
- The panel fills the measured slot above playable content. Its content scrolls
  internally when copy or accessibility text needs more room. When the slot is
  too short for close, copy and navigation to coexist without overlap (for
  example phone landscape at 200% text), the whole panel scrolls: close stays
  upper-right and the navigation remains a full-size target below the copy.
  Nothing is silently clipped or removed.
- Pause, Reset, Share and the result sheet hide the panel without closing the
  game-owned hint state; resuming remounts and focuses it. Escape from the host
  panel or from gameplay focus dismisses only the hint. Ordinary dismissal
  returns focus to the runtime's Hint trigger. A Hint press while the panel is
  open only glows the panel; moves never close/change it or reset the cooldown.
- Reader mode maps the reader colours on the panel and disables motion; the
  theme otherwise inherits the game palette from the player host. The old
  in-runtime extra panel padding variables and short-height panel CSS were
  removed.
- On wider desktop side-by-side layouts (at least 801px wide and 541px tall),
  Sudoku and Nonograms float the board and controls vertically centred instead
  of bottom-aligning them. Stacked/portrait and short landscape layouts keep the
  bottom-aligned mobile arrangement. The panel slot still ends 8px above the
  higher of the board and controls (`playAreaTop`), so on desktop the panel sits
  above the centred play area and still covers the top bar and runtime header.
- Device bottom safe areas are owned by the host
  (`padding-bottom: max(0px, env(safe-area-inset-bottom))` on the cartridge game
  frame). The runtime supplies only an 8px inner bottom gap and no longer adds
  its own `env(safe-area-inset-bottom)`. This removes the old 16px host + 14/12px
  runtime double padding while keeping safe areas intact, so the board and
  controls sit lower. Horizontal and top spacing are otherwise unchanged.

## Implementation map

- `packages/cartridge-runtime/src/protocol.ts`, `client.ts`, `package.ts`,
  `index.ts`: protocol v3 hint types/schemas, the `hint` client method,
  `onHintAction`, action dedupe, guard protocol/mode checks, contract→protocol
  mapping, host contract versions `[2, 3]`. `zod-config.ts` (imported first by
  the host, server and runtime entries) runs Zod without its eval-based JIT
  probe so strict CSP consoles stay clean.
- `apps/web/src/cartridge-host.ts`: contract→protocol handshake, hint callback,
  `sendHintAction`, protocol-version-aware ready/init.
- `apps/web/src/PlatformHintPanel.tsx` and `platform-hint.css`: platform-owned
  panel (inline title/explanation, fixed close, navigation, dots, cooldown ring,
  swipe/keyboard, compact mode, reader/theme/reduced-motion).
- `apps/web/src/CartridgePlayer.tsx` and `cartridge-player.css`: hint state,
  geometry measurement, overlay/topbar/notice inertness, pause/overlay hiding,
  focus and action routing.
- `packages/cartridge-design-system/src/StrategicHint.tsx`,
  `design-system.css`, `labels.ts`, `README.md`: trigger only; generic
  `'Hint, step {step} of {steps}'` label (old fixed label retained for cached
  packages); panel CSS removed.
- `packages/sudoku/runtime/*`, `packages/nonograms/runtime/*`: emit hint
  snapshots, process actions, Escape and pause/resume focus handling; removed
  `StrategicHintPanel`, `hintArea`, panel CSS and panel ids. Nonogram game hint
  policy/state/tests are unchanged.
- `packages/cartridge-sdk/src/manifest.ts`, manifests, generated registry:
  contract 3 / supported `[3]`; package versions; no manifest fields added.
- `packages/cartridge-sdk/src/repository.test.ts`: enforcement that runtimes
  cannot render/style a panel and every runtime hint trigger publishes platform
  hint state and handles platform actions.
- Documentation: [contract](cartridge-contract.md),
  [decision record](cartridge-contract-proposal-platform-hint-panel.md),
  [migration specification](cartridge-architecture.md),
  [architecture](architecture.md), [new-game rules](new-game-rules.md),
  [testing](testing.md), [Nonograms](games/nonograms.md), [AGENTS.md](../AGENTS.md)
  and the design-system README.

## Verification

Commands run from the feature worktree on the final build:

| Check | Result |
| --- | --- |
| `npm run typecheck` | pass |
| `npm test` | 443 pass, 0 fail |
| `npm run build` (`cartridges:check` + packages + web + server) | pass |
| `npm run cartridges:check` | pass |
| `npm run architecture:check` | pass (277 files, 1,257 imports) |
| `npm run changelog:check` | 39 fragments valid |
| `tests/sudoku-smoke.mjs` (fresh disposable PostgreSQL) | pass |
| `tests/nonograms-smoke.mjs` (fresh disposable PostgreSQL) | pass |
| `tests/localization-smoke.mjs` (Dutch/English, offline) | pass |
| `npm run test:browser` (full browser suite on disposable PostgreSQL, including all smokes through Phase 6/2048, isolation and runtime flows) | pass |
| Desktop/mobile layout assertions in `tests/smoke.mjs` (1440×945 and 3840×1600 board and controls vertically centred; desktop panel clears them and covers the header; phone portrait and short landscape remain bottom-aligned) | pass |
| Desktop and mobile layout probes on the live HTTPS preview (900×700, 1024×768, 1280×900, 1366×768, 1440×945, 1920×1080; phone 393×852 and 812×375) | pass |
| Playwright Firefox public-preview probe (Quick Play, panel overlay/typography/top-bar inertness, stationary board on a move, Escape/focus restoration, compact 200% landscape, Nonograms panel, clean CSP) | pass |
| Secure-origin preview smoke (Sudoku, Nonograms, 2048 Quick Play; hint panel; clean CSP) | pass |

Unit coverage added: protocol v3 hint schema/validation, guard protocol/mode
rules, contract/protocol compatibility and cached contract-2 acceptance, host
cached-generation fallback with a contract-3 package, platform panel markup
(inline bold title + dash + normal explanation, no lightbulb/apply, close
upper-right, compact navigation/ring/dots, compact mode), and repository
enforcement. Browser coverage updated: host-owned panel DOM and focus,
top-bar/header coverage and inertness, inline typography, close position,
200% host+runtime text, short/landscape compact scrolling, desktop board/control
centring with a desktop hint panel above them, mobile bottom alignment,
visibility auto-pause and resume, both Escape focus paths, focus restoration,
frozen-open moves and evaluation-on-reopen, cooldown/accounting/persistence,
reset/complete clearing, conflict/ephemeral messages, Dutch/English, offline
restoration and legacy cache migration.

## Preview and manual acceptance

Run a local test-environment preview from a checkout containing this change using the
[development workflow](development.md#run-an-isolated-preview) and
[test-mode settings](deployment.md#test-without-pocket-id), backed by a
disposable database. Use a **secure origin** for acceptance: either an HTTPS
origin (a public preview alias or a trusted local certificate) or `localhost`
through port forwarding. Packaged games, service workers and offline play need a
secure context because browsers restrict Cache Storage, `crypto.subtle` and
`crypto.randomUUID`; plain LAN HTTP cannot load a runtime package. Preview URLs
are specific to the review host and are not recorded in the change.

1. **Sudoku panel overlay and controls.** Open Sudoku Quick Play, request a
   hint. The panel starts at the top bar and covers the gameplay header; the
   title is bold inline with a dash and normal explanation, there is no
   lightbulb, the close is upper-right, and bottom navigation/dots/cooldown ring
   are compact. The board and controls do not move; Back/Reset/Share/Pause in the
   covered top bar are unavailable. Close/Escape dismisses the hint and returns
   focus to Hint; pressing Hint while open only glows the panel.
2. **Hint behaviour while open.** With the hint open, make an incorrect,
   unrelated and then a correct move (and undo): the open hint and its stage
   never change. Close and reopen: a still-relevant/partially applied deduction
   reopens at the previous stage for free; after fully applying or invalidating
   it, the next request after cooldown replaces it.
3. **Pause, overlays and clearing.** While the hint is open, switch away from the
   tab/app to trigger auto-pause, then resume: the panel returns and the
   cooldown did not run during pause. Share/Reset/result hide the panel; Auto
   Solve and reset clear it. Reopen after an offline reload to confirm the
   persisted open/dismissed stage and cooldown restore.
4. **Mobile, text size, language and safe area.** Check portrait and landscape,
   200% browser text size, and Dutch/English. The panel must scroll internally
   or switch to whole-panel scroll without clipping close/navigation, never
   cover playable content, and the board/controls must sit low with only one
   bottom gap. On an installed PWA/notched device, confirm the bottom safe area
   is preserved.
5. **Nonograms.** Repeat the panel checks in Classic and Color (beta), including
   the eight-second per-stage cooldown, pause-aware cooldown, conflict/ephemeral
   hints and offline hint restore. Confirm the board/controls remain usable and
   stationary and the Color palette is unchanged.
6. **Desktop layout.** On a desktop viewport the board and controls float
   vertically centred, and the hint panel still opens above them, covering the
   top bar and header without overlapping the board or controls. Phone portrait
   and short landscape layouts keep the bottom-aligned arrangement.
7. **Compatibility.** New packages update automatically; a cached contract-2
   package remains playable with its embedded panel until updated. (A live old
   artifact is not part of the preview; compatibility is covered by contract
   and host fallback tests.)

## Known boundaries

- Only the strategic hint panel moved. Zip's next-step hint stays in its
  existing implementation; no other game was migrated.
- The runtime layout at extreme 200% text in a short landscape viewport can be
  dense; the platform panel switches to whole-panel scrolling so close and
  navigation remain reachable without overlapping, and tests cover that path.
- Old cached contract-2 packages intentionally keep their old in-iframe panel
  and top-bar behaviour; only current contract-3 packages use the new platform
  panel.
- This change does not add a universal hint engine, a generic overlay framework,
  cross-boundary DOM access or game-id branches.
- Phase 6 (2048) merged into `main` through PR #111 while this change was in
  review; the change now includes that merge. 2048 was rebuilt under runtime
  contract/protocol 3 (package version 3) with no behaviour, save or seed
  changes, and it has no strategic hint UI; its smoke and the rest of the full
  browser suite pass.
- Zod is configured with `jitless: true` by `packages/cartridge-runtime/src/zod-config.ts`,
  imported first by the host, server and runtime entries. Its optional JIT
  feature probe calls `Function("")`, which strict CSP pages report as a blocked
  eval even though Zod catches the throw. Validation behaviour is unchanged;
  this keeps host and runtime consoles free of the `securitypolicyviolation`
  report. The earlier preview failures were caused by opening the preview over
  plain LAN HTTP (not a secure context, so `crypto.randomUUID` and service
  workers are unavailable); the preview is now served over the public HTTPS
  origin.
