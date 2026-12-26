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
  timer in smaller type.
- Keep live timer and score values inside the runtime. Do not add a per-tick
  runtime protocol message just to render the header.
- The page shell supplies safe inner spacing from the cartridge viewport and
  consistent spacing between the header and game layout. Games retain their
  board rendering, control arrangement and appropriate sizing.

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

## Other shared components

- `StrategicHintTrigger`, `StrategicHintPanel`: shared strategic hint trigger and
  single compact panel. When the panel is visible the trigger keeps its active
  visual state. Pressing the gameplay Hint button while the panel is open always
  glows the existing panel and never shakes or advances progression. When the
  panel is closed and a cooldown is active, the remaining cooldown fills the
  trigger from the bottom using the Zip-style gradual fill; it has no numeric
  countdown and is absolutely positioned so it never changes the button's
  dimensions. A closed staged hint is evaluated by the game when Hint is pressed
  again: still-relevant or partially applied advice reopens immediately at its
  previous stage (even during cooldown); fully applied or no-longer-relevant
  advice is cleared and the game requests a new hint, respecting the remaining
  cooldown. If no hint is available and the cooldown runs, the trigger gives
  short shake feedback and never starts a new hint while cooling. The game
  passes the configured cooldown duration.
- The panel is one container: a compact title row with the lightbulb, technique
  name and dedicated close button no longer overlapping the explanation; the
  explanation taking the remaining height; and a compact bottom navigation row
  with previous/next arrows and centred stage dots. Navigation arrows have no
  separate button background or border. An arrow with no previous/next stage is
  hidden while its slot and the centred dots keep their layout; the next arrow
  is hidden at the final stage. The forward arrow carries the circular cooldown
  ring and no numeric label. `step` is the viewed stage and `revealedStep` the
  highest unlocked stage. Previous, keyboard left/right and simple horizontal
  swipes only revisit revealed stages; the forward control is the only
  progression action and only when the game permits it. Stage changes use a
  subtle content transition. There is no carousel, neighbouring-card preview,
  padlock, resistance/bounce or drag handle. The component adds no used counter.
- The panel owns presentation, title/explanation layout, revealed-stage
  navigation, stage motion, cooldown ring, trigger feedback and accessibility.
  The game owns solving logic, stage text, board highlighting, validation, stage
  counts, configured cooldown durations/policy, accounted hint state and its
  persistence. The shared component never invents unrevealed content. A game
  persists the original hint's identity, unlocked/viewed stages, open or
  dismissed panel, cooldown and accounting in its own attempt save; restoring
  preserves that state and the game evaluates relevance against the current
  board only when Hint is pressed again. Historical saves without hint state
  restore no hint. The panel fills the available header
  space and must not move, resize or cover the board or gameplay controls;
  content scrolls inside short, reader or enlarged-text viewports. Hints never
  include an action button that applies the deduction or solves the cell; the
  player makes the move themselves. While a hint is open, player moves (correct,
  incorrect, unrelated, notes or undo/redo) never close, replace or change it,
  and never start or reset its cooldown; pressing Hint while open only
  highlights it. Close/Escape dismiss the panel without evaluating or charging
  it and without correctness feedback, keeping the original deduction stored.
  On the next Hint press the game evaluates it against the current board: still
  relevant (including partially applied) reopens immediately at the previous
  stage for free; fully applied or no longer relevant clears it and requests a
  new hint, respecting any remaining cooldown. Reset and puzzle completion (and
  Auto Solve) clear the hint. Conflict/no-hint/unsolvable messages are not
  deductions: they are not persisted, charged or cooled down, but while open
  they also stay unchanged under moves until closed. Games own validity and
  resolution; no universal resolution engine is added. Games with
  multi-tiered/phased hints bottom-align the board and controls in the gameplay
  area so the header slot is as large as possible (Sudoku and Nonograms use this
  layout). Close and
  Escape dismiss only the panel. Nonograms uses this shared panel from Phase 5
  while keeping its game-owned hint policy (one use per requested hint and an
  eight-second cooldown per newly revealed stage); Zip's simpler next-step hint
  remains unchanged until its migration.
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

- `src/header.test.ts` covers shared timer/score formatting and vocabulary plus
  the simplified hint panel, hidden end-stage arrows, trigger cooldown fill,
  circular cooldown ring, no apply/solve action, and the absence of drag or
  used-counter chrome. `packages/sudoku/src/grid-hint.test.ts` covers hint
  candidate emphasis with pencil marks. Sudoku's browser coverage also checks
  open/closed Hint feedback, cooldown visibility, revealed-stage navigation and
  swipe, keyboard navigation, persisted hint state across full restarts, stable
  layout, target styling with notes, pause-aware cooldowns and history
  accounting. Both migrated-game browser suites check completed layout and
  inactive controls.
- `packages/cartridge-sdk/src/repository.test.ts` requires runtime gameplay
  packages to use `GameplayHeader` and the shared page shell.
- `tests/sudoku-smoke.mjs` and `tests/sokoban-smoke.mjs` cover the rendered
  header, shared variants, active states, timer and viewport fit/clipping.
  `tests/sudoku-smoke.mjs` also drives the strategic hint panel through its
  stages, cooldowns, feedback, persistence, layout stability, accounting and two
  number-pad layouts; `tests/smoke.mjs` covers reader/reduced-motion stage and
  feedback behavior.
