**Sudoku runs as an isolated game cartridge.** Sudoku now uses the
platform-owned gameplay shell for Pause/Resume, Reset confirmation, Share, Auto
Solve in test environments, the result sheet and offline package restore. Quick
Play and seed review generate in the cartridge worker; packs, historical saves,
seeds and Daily Challenges keep working. Sudoku hints use the shared strategic
hint trigger and compact panel with a pause-aware, per-stage cooldown. The
platform no longer loads Sudoku's legacy browser player, generation worker or
game CSS.

**Shared gameplay header and controls.** Sudoku and Sokoban now render the same
compact game-name header with mode/difficulty context, timer and optional score,
and use the shared primary, secondary and toggle control styling. Sokoban's
redundant Time and Eggs home statistic cards are removed, Undo replaces Undo
move, and the Sudoku title and Hint button no longer clip at the cartridge
viewport.

**Compact Sudoku hint panel and controls.** The shared hint panel now replaces
the gameplay header/timer above the board and never moves, resizes or covers the
board or gameplay controls. It shows the technique, stage, body and one
progression control with cooldown fill/time; the Hint button opens, reopens,
highlights or shakes without advancing. Each newly revealed stage counts once
and starts its own cooldown; dismissal/reopening, unrelated moves and pause keep
valid hints, and reopening does not bypass the cooldown. The panel has no drag
handle or hints-used counter. Sudoku's secondary actions are exactly
Undo/Redo/Notes and Auto notes/Erase/Hint in equal cells, and the 3×2 Mini and
5-top/4-bottom Standard number pads replace the old single-row layout.
