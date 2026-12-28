# Aviarium cartridge design system

This package contains game-agnostic presentation primitives bundled into
isolated cartridge runtimes. It does not import platform application modules,
game implementations or platform state. Colours come from the game's validated
theme tokens; components own structure, hierarchy, spacing, shape, type, states
and touch targets.

## Gameplay page and header

Use `GameplayHeader` at the top of a runtime gameplay page and give the page
root the `cds-gameplay-page` class (plus `cds` for shared box sizing):

```tsx
<section className="cds cds-gameplay-page play-page my-game-play">
  <GameplayHeader
    titleId="my-game-title"
    title={t('My game')}
    subtitle={[t('Quick Play'), t(difficulty), ...].join(' · ')}
    timeMs={clockMs}
    score={score}
    labels={init.platformLabels}
    locale={init.locale}
  />
  {/* game-owned board and controls */}
</section>
```

- The title is the game name, not the current level or difficulty.
- The subtitle carries the mode, difficulty, pack/level and applicable board
  metadata. Keep it compact and join parts with ` · `.
- Show the timer and an optional score only when the game has them. The header
  does not reserve a stats column for absent information. Scores sit under the
  timer in smaller type. A game may also pass `bestScore` to show its previous
  best under the score; pass `null` to reserve the Best stat for a game whose
  best is not available yet and render an em dash.
- Keep live timer and score values inside the runtime. Do not add a per-tick
  runtime protocol message just to render the header.
- The page shell supplies safe inner spacing from the cartridge viewport and
  consistent spacing between the header and game layout. The host player frame
  owns the device bottom safe-area inset; the gameplay page supplies only an 8px
  inner bottom gap and must not add `env(safe-area-inset-bottom)` or another
  bottom inset, which would double-pad. Games retain their board rendering,
  control arrangement and appropriate sizing.
- The strategic hint panel is platform-owned and is not rendered by this
  package; see [Strategic hints](#strategic-hints).

## Control variants

Use shared classes instead of reimplementing shape, border, typography, focus,
disabled or active states:

- **Primary gameplay input:** `cds-button cds-button--primary` (filled). Use
  for number pads, directional pads and other primary inputs.
- **Secondary action:** `cds-button` (outlined). Use for Undo, Redo, Erase,
  Hint, Share-like runtime actions and other secondary controls.
- **Toggle action:** `cds-button` with `aria-pressed`. The shared active state
  is visually distinct and available to assistive technology.
- **Quiet action:** `cds-button cds-button--quiet` when a control intentionally
  has no border.
- **Stacked/icon buttons:** `cds-button--stacked` and `cds-button--icon` where
  the arrangement calls for them.

Games may adjust layout, sizing and padding for their control arrangement, but
must not replace the shared radius, border, colour treatment, typography,
interaction feedback, disabled state or focus treatment. Theme colours remain
game-specific. Games choose which controls they need and whether a conventional
button is appropriate for their mechanics; board cells and game objects remain
game-owned.

Use consistent terminology for equivalent actions across games, for example
`Undo`, not `Undo move`. The platform keeps the `Undo move` label only so
previously downloaded Sokoban packages can still render their older controls;
new controls and guide examples must use `Undo`. Use the standard platform
labels passed in the runtime handshake for shared vocabulary (`Time`,
`Score`, `Undo`, `Hint`, etc.).

## Strategic hints

`StrategicHintTrigger` is the game-placed gameplay Hint button for games that
declare `hints: 'strategic'`. The strategic hint panel itself is **owned and
rendered by Aviarium** ([PlatformHintPanel.tsx](../../apps/web/src/PlatformHintPanel.tsx),
[platform-hint.css](../../apps/web/src/platform-hint.css)), not by this package.
`StrategicHintPanel` was removed from the exports and CSS on 2026-12-26; runtimes
must not render or style a hint panel.

The trigger:

- shows the lightbulb, `Hint` label and standard states. Its props are `labels`,
  `open`, `hasHint`, `step`, `steps`, `coolingDown`, `cooldownRemainingMs`,
  `cooldownDurationMs`, `disabled`, `ariaDisabled`, `controlsId`, `id`,
  `className`, `onClick` and `shakeKey`;
- keeps its active/open state while the panel is visible. Pressing it while open
  only asks the game to glow the existing panel; it never advances or resets the
  hint;
- when closed and a cooldown is running, fills from the bottom with the remaining
  cooldown (the game supplies `cooldownDurationMs`). The fill is absolutely
  positioned, has no numeric countdown and never changes the button's
  dimensions;
- with an unresolved dismissed hint, reopens it immediately at its viewed stage
  even during cooldown. With no unresolved hint and a cooldown running, pressing
  it gives short shake feedback and starts no hint;
- uses the generic platform label `'Hint, step {step} of {steps}'` for staged
  state. The old fixed `'Hint, step {step} of 3'` and other panel-only platform
  labels remain in the standard vocabulary only so cached contract-2 packages
  can still render their embedded panel; new code must use the generic label.
  `controlsId` remains only for old in-iframe panels; new runtimes omit it
  because ARIA IDREFs cannot cross the runtime/host document boundary.

Hint content, solving, identity, stage counts and progression, highlighting,
cooldown durations and enforcement, validity/resolution, accounting and persisted
hint state stay game-owned. A runtime using strategic hints must publish a
protocol-v3 `hint` snapshot (including `playAreaTop`) and handle `hintAction`
intents; the platform renders the panel over its top bar and the runtime header,
never covering the board or controls. See
[the cartridge contract](../../docs/cartridge-contract.md#standard-controls-and-runtime-modes)
and [the game contract](../../docs/game-contract.md#presentation-ownership).

Keep the existing interaction and game-policy rules:

- Hints never include an action button that applies the deduction or solves the
  cell; the player makes the move themselves.
- While a hint is open, player moves (correct, incorrect, unrelated, notes or
  undo/redo) never close, replace or change it; the original deduction, stage,
  progression, content and highlights are preserved. Pressing Hint while open
  only highlights the panel, and moves never start or reset the cooldown.
- Close/Escape dismiss the panel without evaluating or charging it and without
  correctness feedback; the previous deduction stays stored. On the next Hint
  press the game evaluates it against the current board: still relevant
  (including partially applied) reopens immediately at the previous stage for
  free; fully applied or no longer relevant clears it and requests a new hint,
  respecting the remaining cooldown.
- Reset and puzzle completion (including Auto Solve) clear the hint.
  Conflict/no-hint/unsolvable messages are not deductions: they are not
  persisted, charged or cooled down, but while open they stay unchanged under
  moves until closed.
- Games own validity and resolution; there is no universal hint-resolution
  engine. A game persists the original hint identity, revealed/viewed stages,
  open/dismissed state, usage and remaining cooldown in its own attempt save.
  Restore preserves that state regardless of later board changes; historical
  saves without hint state restore no hint.
- Games with multi-tiered/phased strategic hints keep the board and controls
  bottom-aligned on stacked/portrait and short landscape layouts so the playable
  area above the board has the maximum room for the platform panel, and float
  them vertically centred on wider desktop side-by-side layouts (Sudoku and
  Nonograms). Zip's simpler next-step hint remains game-owned and unaffected by
  the platform panel.

## Other shared components

- **Inactive gameplay controls.** A completed game keeps its gameplay controls
  rendered in the same positions and uses the shared disabled state. Do not
  remove the control region, switch the board layout, rely on platform DOM
  inspection or make controls only visually inactive. Disabled controls must be
  real disabled buttons (or an equivalently non-actionable board group) so they
  cannot be activated by pointer, touch or keyboard. The platform result sheet
  owns completion and the result lifecycle.
- Standard platform labels: `labels.ts`.
- Shared styles: `design-system.css`.

## Conformance

- `src/header.test.ts` covers shared timer/score/best formatting and vocabulary plus
  the strategic hint trigger: open/active state, closed-panel cooldown fill,
  generic stage label, shake feedback, and the absence of a panel export or
  panel CSS. The platform panel's markup and presentation are covered by
  `apps/web/src/platform-hint.test.ts` and the browser suites.
- `packages/cartridge-sdk/src/repository.test.ts` requires runtime gameplay
  packages to use `GameplayHeader` and the shared page shell, and enforces the
  platform hint panel boundary: runtimes cannot render or style a panel, and
  strategic-hint runtimes must publish `client.hint(...)` with `playAreaTop`,
  handle `onHintAction` and expose a `hintAction` handle; the design system must
  not export or style a panel; the platform panel must exist.
- `packages/sudoku/src/grid-hint.test.ts` covers candidate emphasis with pencil
  marks; `hint-state` tests cover restoration and historical saves.
- `tests/sudoku-smoke.mjs`, `tests/smoke.mjs`, `tests/localization-smoke.mjs`
  and `tests/nonograms-smoke.mjs` cover the rendered header, shared trigger,
  host-document panel (geometry over the top bar/header, covered-chrome
  inertness, focus/Escape/pause/200% text/reader/reduced motion), stable
  board/control geometry, accounting, persistence and the two number-pad
  layouts. See
  [verification](../../docs/testing.md#platform-owned-strategic-hint-panel).
