**Nonograms runs as an isolated game cartridge.** Nonograms now uses the
platform-owned gameplay shell for Pause/Resume, Reset confirmation, Share, Auto
Solve in test environments, the result sheet and offline package restore. Quick
Play and Play a seed prepare puzzles in the cartridge worker; packs, historical
saves, saved Color puzzles and existing Classic/Color seed codes keep working.
The play screen uses the shared game-name header, shared control styling and the
shared strategic hint panel, while Nonograms keeps its existing hint accounting
and eight-second per-stage cooldown. Hints and Show timer now live in the
platform-owned **Game settings** surface. The platform no longer loads
Nonograms' legacy browser player, hint card, guide, worker or game CSS, and an
existing Nonograms download moves to the packaged cartridge on the next online
check.

**Quick Play keeps Color beta and shows Grid size only for Color.** Color
Nonograms and the Painted Aviary pack remain beta content inside the stable
Nonograms game and stay hidden unless **Show beta games** is on. Grid size is
offered only with the Color variation; Classic chooses its board size through
difficulty. Quick Play no longer shows an Options section, and previously saved
Quick Play selections start from the default choices. Newly generated Classic
levels show the `Classic` title, while historical generated levels keep their
stored title; History and pack trails show `Grid size: 5x5` (and `Colors` for
Color levels) instead of the previous `5 × 5` wording.


**Per-game settings save without a preference loop.** Toggling a Game setting
now sends one preference update and clears the pending value; nested Game
settings no longer resend the same update or hold up result and offline sync.


**Preview fixes.** Quick Play, Play Seed and New game now fall back to the same
deterministic generator when a browser blocks the package worker (for example
restricted Firefox settings or extensions), instead of reporting that the puzzle
could not be prepared, and preparation failures log their error code. The
Nonogram menu and platform surfaces use the legacy blue-grey game page with
cream controls and softer borders, while the board keeps cream paper and blue
clues.


**More room for hints.** Nonograms now bottom-aligns its board and controls like
Sudoku instead of vertically centring them, so the shared multi-stage hint panel
has the maximum header space above the board. Bottom alignment is the documented
default for games with multi-tiered/phased hints.


**Hints never solve the move for the player.** The Apply deduction button was
removed from Nonogram hints (and from Sudoku's elimination hint under the same
rule), along with the shared hint-panel action API. A hint names and highlights
the target; the player marks the square or eliminates the candidate themselves,
which resolves the hint and keeps the cooldown.

**Library card backdrop.** The Nonogram card in the game library has a blue
tinted backdrop again at every column count in light and dark mode. The legacy
blue tint was restored, which also tints menu controls; the runtime board keeps
its cream paper and blue clues.

**Hints stay open while a deduction is applied.** In Nonograms and Sudoku a
revealed strategic hint no longer closes automatically when the player applies
part or all of its deduction, adds no success feedback, and does not start or
reset a cooldown. The player dismisses it explicitly. Dismissing a pending hint
keeps its progression and free reopening; dismissing a resolved hint clears it
so the next request may generate a new hint after any remaining cooldown. The
game validates board changes and silently clears obsolete advice; normal puzzle
completion is unchanged.
