# Nonograms

Status: shipped game with two variations, **Classic Nonograms** and **Color
Nonograms**. This document records the product and technical decisions for the
game. Platform-wide rules are in [rules for adding a game](../new-game-rules.md)
and [the game contract](../game-contract.md).

## Identity

- Public title: **Nonograms**. Route: `/games/nonograms`.
- Game id: `nonograms`. Package: `@aviarium/nonograms`.
- Variation is a property of a level's content, not a separate game id. A pack
  may mix Classic and Color levels.
- Tags: Logic, Picross. Input: keyboard, pointer, touch. E-reader: supported.
- Built-in packs: Sulphur-crested Cockatoos (Classic campaign) and Painted
  Aviary (six Color pixel-art puzzles).

## Player rules

### Classic

- Each row and column clue is a list of run lengths. Filled runs of one line
  are separated by at least one blank square.
- A line is fulfilled when its filled runs match its clues, wherever they sit.
  That is clue feedback, not a claim that the filled squares are correct.
- A cell is unmarked, filled, or marked blank. Blank marks are optional.

### Color

- Every clue also has a color. A filled square must use the color of its run.
- Different colors may touch. A color change starts a new run without needing
  a blank square. Two runs of the same color still require at least one blank
  between them.
- The palette is a fixed, named set (blue, orange, green, red, yellow, purple,
  teal, brown). A level stores the colors it uses in a stable order.
- The player chooses a palette color and fills with it. A different palette
  color replaces an existing fill; blank marks and other colors are preserved.
  The Color palette starts with a blank choice; blank cells use the same `×`
  as Classic. Erase works as in Classic.
- The board is solved when every line's colored runs match its clues exactly.
- Color names are included in the accessible cell and line labels. Color is the
  only visual color cue; a color-blind pattern mode is out of scope for this
  release.

## Content and saves

- A Classic puzzle is `{ rows: number[][], columns: number[][] }`.
- A Color puzzle adds `colors: PixelColor[]` and stores each run as
  `{ length, color }`. Clues are derived from a picture in Studio or built-in
  content; the picture notation uses `.` for blank and `b/o/g/r/y/p/t/n` for
  the palette.
- Save formats are versioned independently of content:
  - format 1: Classic marks `0` unmarked, `1` filled, `2` marked blank.
  - format 2: Color marks `0` unmarked, `1` marked blank, `2+` palette slot.
  - Legacy format 1 saves and levels keep their meaning. A Color level rejects
    a format 1 save and a Classic level rejects a format 2 save.
- Color saves validate that every mark is inside the level's palette, that the
  board and undo history have the right length, and that `completed` exactly
  matches the clues. A completed attempt is still final; reset clears only
  input.

## Solver and verification

- `solvePuzzle` dispatches to the Classic bitmask solver or the Color line
  solver. Both use line deduction only; a level must be solvable without
  guessing before Studio or a built-in pack accepts it.
- The Color solver generates every legal placement of a colored line. Different
  colors may be adjacent; same-color runs receive a mandatory gap. It
  intersects placements across rows and columns until every cell is forced.
- Hints use the same placements. A hint reports a forced square and, for Color,
  the palette color or a blank mark. Hints never guess and never change the
  leaderboard value.

## Screen and interactions

- The play screen fits the dynamic viewport. The board derives its cell size
  from both available dimensions, and on a phone it spans the full viewport
  width. It is vertically centered in the space left by the title and tools.
  Rows have a fixed cell height, so a clue can never pull the grid apart.
- Classic clues are compact plain numbers. A completed line dims its clues; a
  conflicting line turns its clue numbers red and shakes them briefly. There are
  no check or exclamation symbols. The board has the usual blank `×` mark.
- Color clues are number boxes tinted with the run color. The text switches
  between white and near-black per theme so every token keeps a readable
  contrast. Empty lines show no clue box.
- Color puts the blank mark first in the palette, before the color choices.
  Blank cells use the same `×` as Classic. Empty lines show no clue at all. A
  completed line darkens its number boxes. A conflicting line shakes its clues
  for about 0.2s, without changing the clue colors.
- The Classic tools are Fill, Mark blank, Erase, Undo, and Hint. A Color level
  replaces Fill with a centered palette row: blank first, then the colors,
  followed by Erase, Undo, and Hint. Each color is a rounded-square swatch with
  a 44px tap target.
- Drag paints multiple squares. Starting on a matching mark clears it. Undo
  reverses one stroke. A keyboard uses arrows to move, Space for the selected
  tool, X for a blank mark, and number keys 1–8 to fill with a palette color.
- The shared Aviarium result sheet shows the time and, when hints are
  available, Hints used. Grid size, colors, difficulty, and pack stop are not
  additional result scores; color is informational and the leaderboard is
  still fastest verified completion.
- Reader mode and reduced motion follow the shared rules. The color backdrop
  is faint during play so the clues and cells stay dominant. Reduced motion
  skips the shake; the clue descriptions and red Classic clue color still carry
  the conflict for assistive technology.

## Studio

- The editor has a **Use colors** switch. Enabling it keeps the drawing and
  starts every filled square as the selected color; disabling it keeps the
  filled squares and removes their colors, with a confirmation.
- In color mode the editor shows all eight palette swatches. Selecting one and
  clicking a square draws or recolors it. The level's content palette contains
  only the colors actually used, with a one-color fallback for an empty board.
- Color levels store an optional `colorPicture` so an unfinished, unsolvable
  drawing can be reopened and corrected. Publication still verifies the clues
  with the color solver.
- Authored levels use the existing pack and revision model. Changing colors,
  runs, or the palette changes the content and therefore advances the level
  revision when the pack is republished.

## Built-in Painted Aviary pack

Six authored levels, one chapter, played in order:

1. Blue Egg — 5 × 5, three colors.
2. Garden Frame — 10 × 10, three colors.
3. River Fish — 10 × 10, two colors.
4. Bottlebrush — 10 × 10, two colors.
5. Red Bird — 15 × 15, three colors.
6. Gum Blossom — 15 × 15, three colors.

The pack cover is generated from the same pixel art and is used on the catalog
card and chapter overview. The play backdrop is deliberately faded.

## Quick Play and generated Color levels

- Color is beta: its Quick Play variation and the built-in Painted Aviary pack
  are listed only while **Show beta games** is enabled. Classic is unaffected.
- **Variation**, **Difficulty**, and **Grid size** are the primary Quick Play
  controls because they change the board substantially. **Variation** is hidden
  when it would only offer Classic. Hints and the timer stay under **Options**.
- Quick Play has a **Variation** choice: Classic or Color. The choice is stored
  with the player's board settings.
- Color difficulty controls the palette width: Easy uses two colors, Medium
  three, and Hard uses three or four. The generator draws overlapping pixel shapes, verifies
  the result with the Color line solver, and retries until it is solvable.
- The seed descriptor keeps generator version 1 and adds `variation` with a
  Classic default. Existing Classic seed codes and generated levels therefore
  keep their meaning; only a Color choice changes the generated board.
- Quick Play Color leaderboards use separate keys, such as
  `quick:color:10:Medium`, and display a **Color** badge. They never mix with
  Classic results. The per-puzzle cooldown includes the palette and runs.
- Daily Challenges remain Classic Nonograms for now.

## Compatibility and non-goals

- Color leaderboard pack levels use the exact level revision, like every other
  pack level.
- No new game id, route, table, or scheduler is introduced. The platform pack,
  save, leaderboard, and challenge contracts are unchanged.
- Color-blind pattern cues are intentionally out of scope for this release.

## Verification scenarios

- Open Painted Aviary, confirm the cover and six levels, play Blue Egg, choose
  each palette color, fill squares, and confirm the colored clues and completion.
- Use a color hint through all three stages and confirm the final instruction
  names the color.
- Complete a row and a column and confirm their number boxes darken; create a
  conflict and confirm the affected clue rows/columns shake briefly, without
  an underline and without losing their colors.
- Switch to reader mode on light and dark themes and confirm the board remains
  usable with colored clue boxes and solid fills.
- As an editor, create a pack, enable colors, draw a deducible picture, confirm
  **Valid · unique solution**, test play, and publish it.
- Reload a color save and confirm the palette and marks restore. Submit a
  forged completed save and confirm the server rejects it.
- Start a Color Quick Play at each size and difficulty, confirm the generated
  board is solvable and its leaderboard is separate from Classic.
- Check 15 × 15 Color play at 390 × 844 and 812 × 375 with no scrolling or
  clipped controls.
- Check the guide's Color Nonograms section in English and Dutch.
