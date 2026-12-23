# Aviarium result sheet

The result sheet is Aviarium's single end-of-run experience. It is owned by
Aviarium: the platform chooses its layout, animation, leaderboard presentation,
buttons, focus behavior, and responsive form. A game supplies only the facts
and the intent for the next step. It must not render its own completion overlay,
inline success panel, celebration animation, result buttons, or leaderboard rows.

Every current game uses the result sheet: Sudoku, Nonograms, 2048, Zip,
Minesweeper, and Sokoban, including the beta games. It follows the platform
[presentation ownership](game-contract.md#presentation-ownership) boundary:
games supply facts and intent, never markup or CSS for a platform surface.

## Completed gameplay surface

Completion keeps the game's board and gameplay controls rendered in their
existing positions and dimensions behind the platform result sheet so the final
move and the sheet appear without a layout jump. All gameplay interactions that
are invalid after completion are disabled with real disabled semantics; controls
are not removed, hidden through platform DOM manipulation or left clickable.
The shared design system owns the inactive control presentation. The platform
owns the result sheet and completion lifecycle; the game owns its layout and
game-specific input disabling. Applicable platform-owned Back and Share remain
available according to the top-bar rules.

## The game's main scoring model

`GameDefinition.scoring` is declared once in the shared game definition:

- `label`: a localization key for the measure, such as `Time` or `Score`.
- `format`: `time` (milliseconds) or `number`.
- `lowerIsBetter`: the direction of the game's main measure.

The result value itself is submitted per run. A lower-is-better score and a
higher-is-better time are both valid because direction is separate from format.
Leaderboard registration remains a separate part of the contract; it can group
or rank results differently, and a game can have more than one board. The
after-game section compares against the board the primary result belongs to.
Other boards, such as 2048's Time to 2048, are reached from the game's
leaderboard hub. Choosing between multiple boards from the result sheet itself
is not part of this contract yet.

## What a game submits

Each game player calls `reportResult` when a run ends with a
`GameResultSubmission`:

- `title` (optional): the game's own title, already localized. Aviarium uses
  `Run complete` when it is missing or empty.
- `primary`: the raw value for the declared main scoring model.
- `metrics` (optional): zero to four additional measurements, each with a
  label, a raw number, and an optional `time` or `number` format. Aviarium
  displays at most four and hides the metric grid when there are none.
- `celebrate`: whether this ending calls for the shared celebration.
- `ranked`: whether this ending belongs to a leaderboard comparison.
- `newGame` (optional): the game's recipe for a fresh board with the same game,
  mode, difficulty, and settings. Aviarium owns the New game button and decides
  where that action is offered.

A game does not send colors, markup, CSS, an animation name, a layout, a
button label, or leaderboard rows. Titles and metric labels are content; the
sheet owns their presentation.

Additional metrics describe how the run went. They are independent of whether
the player reached the game's goal. Hints used, moves, undos, and flags are
useful examples. Cell count, board size, difficulty, pack name, and other static
or progress-dictated values are not additional performance scores. A game
omits a metric when it is not relevant to that run rather than showing an empty
or misleading tile.

The game also decides whether celebration is appropriate. Aviarium does not
infer a win, a loss, or a milestone from the score. A loss can use the same
sheet with different data and no celebration; it is not a separate screen.

## What Aviarium supplies

Aviarium chooses and renders the complete experience:

- the default title and the primary measurement's formatting from the declared
  scoring model;
- metric formatting, optional section visibility, and the four-metric cap;
- the shared celebration library and which animation is used;
- the sheet's two phases, fold state, transitions, focus trap, reduced-motion
  and reader-mode behavior;
- the leaderboard query and comparison;
- all button labels, order, and navigation;
- the game menu, pack, challenge, and leaderboard destinations.

The action vocabulary is platform-owned:

| Run context | Primary action | Secondary actions |
| --- | --- | --- |
| Random game | New game; a new board with the same settings | Back to menu, Leaderboard |
| Pack level | To pack; the level overview | Back to menu, Leaderboard |
| Daily challenge | Show Challenges; the daily overview | Back to menu, Leaderboard |
| Replay | Back to menu | Leaderboard when the run is ranked |

Back to menu goes to the game menu. Leaderboard opens the board the run was
actually posted to: the game's difficulty/settings board, the exact pack-level
board, or the daily challenge board. A practice/replay run that is not posted
does not show a leaderboard button. A game never supplies those labels.

## Choreography

The sheet starts in a reveal phase:

1. A compact sheet shows only the primary measurement.
2. Aviarium chooses a shared celebration and starts it.
3. Each celebration definition carries its `finishedAtMs` handoff point. When
   the animation reaches that point, Aviarium expands the sheet. The rest of
   the motion may continue behind or around the result while it settles. The
   animation's full `durationMs` is not the gate.
4. The expanded sheet shows the game title, primary measurement, metrics, the
   leaderboard comparison when relevant, and the actions.

When a game does not call for celebration, or the device has reduced motion
enabled, the compact score stays for about one second before the details
expand. The primary result is readable immediately; the details and actions
follow after that short hold.

The small X in the top corner closes the expanded result and removes the dark
modal layer. The final game is fully visible, and its own Back and Share
controls are available again. The score-only sheet stays docked at the bottom.
Tapping that compact sheet brings the details back up without replaying the
celebration. Escape folds an expanded sheet; Escape while folded, the game's
Back, and browser or device Back while folded go to the game menu.

A finished attempt reopened read-only for review (for example a completed daily
challenge opened from its preview) is the final board, not a new end screen, so
it does not open the result sheet.

## The after-game leaderboard

The result sheet uses the leaderboard that matches the run's challenge type:

- A daily challenge shows the actual daily board, labelled **Daily challenge
  leaderboard** so it is distinct from the game's general board, ranked with
  the same best-per-player standings as the full leaderboard. It shows the top
  three, a divider, then the viewer's own place with one neighbour on each
  side. A row already shown in the top three is not repeated, and a viewer in
  the top three needs no second group. The viewer's row is highlighted.
- Other boards show the viewer's actual best row, then the current run placed
  where it would sit if it were that player's best among other players' bests
  when it is not already their best. That current row is a comparison, not a
  new official record.

All rows are computed from best-per-player results. They do not rewrite any
player's standing. A gap marks omitted positions; the platform does not add a
`This run` label because the result and the highlighted row provide the
context. The player's own name is the visible identity.

Leaderboard loading is secondary to the reveal. Aviarium still expands the
sheet and shows the result while it syncs and loads the standings. Offline,
signed-out, unranked, and unavailable cases show a short status instead of a
broken table. The full leaderboard remains a separate screen opened by the
Leaderboard button.

## Mid-run milestones

A milestone is not a finished run and does not use the result sheet. A game may
ask Aviarium to play a shared celebration while the run is still active. The
platform darkens the play surface, pauses interactions, chooses the animation,
and resumes play when that animation reaches its handoff point. No title,
score, metric, or action is submitted for a milestone. 2048 uses this for
reaching the 2048 tile; play continues afterwards.

## Adding a game

1. Declare `scoring` in the shared `GameDefinition`.
2. Submit only data from the game player when the run ends. Never import or
   render a game-owned result overlay or success panel.
3. Supply a fresh-board recipe for the New game action when random play at the
   game's current settings is possible.
4. Keep additional metrics meaningful, numeric, optional, and independent of
   goal progress.
5. Test the expanded sheet, compact fold, Back, post-run leaderboard context,
   pack/challenge labels, reader mode, reduced motion, and 200% text.

The old `CelebrationOverlay` component has been removed. There is no supported
game-owned result screen. If a game needs a genuinely different kind of
ending, that is a platform capability to design and document, not a reason to
add a custom completion panel inside the game.
