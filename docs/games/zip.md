# Zip

Status: stable. Zip left beta after the measured difficulty engine and hints
shipped. Its shared metadata no longer marks the game beta, so it is always in
the library and is available for production daily-challenge selection. Zip runs
as an isolated packaged cartridge: its player, board, next-step hint
and guide demonstrations run in `packages/game-zip/runtime/`, and the platform
owns Pause/Resume, Reset confirmation, Share, test-environment Auto Solve, the
result sheet and offline package restore. This document records the product and
design decisions for Zip. Platform-wide rules for any new game are in
[rules for adding a game](../new-game-rules.md).

## Identity

- Public title: **Zip**.
- Game id: `zip`. Route: `/games/zip`.
- Package: `@aviarium/game-zip`.
- Theme class: `zip-theme`.
- Input: keyboard, pointer, touch. E-reader: supported.
- Zip is a Quick Play-only library game: library card, game menu, Continue,
  History, leaderboards, daily challenges, the interactive guide, the library
  hero slide, offline install, and pre-generated seed pools. It has no pack
  levels and no packs.

## Player-facing rules

- The board can be square, a rectangle, a diamond, an octagon, or an L. Not
  every cell in the bounding box has to be playable.
- Some cells are numbered checkpoints. The line starts on 1, passes every
  numbered cell in ascending order, and finishes on the highest number.
- The line must visit every playable cell exactly once. It moves up, down,
  left, or right; diagonal moves, forked lines, and crossings are impossible by
  construction.
- Thick segments between two cells are walls. A line may not cross a wall.
- A prefix may stop anywhere; it is saved and can be resumed. The run is
  complete only when the playable area is full and the line ends on the last
  number.
- **Drag and tap are different.** While dragging, the line can only be erased
  by retracing the exact route backwards. Dragging sideways onto an earlier
  part of the line does nothing. To jump back to an earlier point, release the
  drag and tap that point; the line truncates there.
- Undo removes the last cell without clearing the run. Reset, in the platform
  top bar with confirmation, returns the line to checkpoint 1 while keeping the
  same attempt, elapsed time and hint accounting.
- The timer starts when the board opens and stops on completion. Time away
  from the play screen is not counted. The result primary value is the active
  time.
- **Game settings** exposes **Hints** and **Show timer** switches. Hints off
  hides the Hint control, and Show timer off hides the clock; the active time
  still records and ranks. The choices are saved with the attempt, and an
  existing attempt keeps the settings it captured. A daily challenge can set
  either option and its rules override the player's account choice.
- There is no move limit, lives, or score. The leaderboard ranks
  completed boards by lowest time on the board's measured difficulty.
- A new Quick Play board uses a seed from the pre-generated pool for the
  selected difficulty when one is available, and a bundled curated board of that
  tier otherwise. **Play a seed** reopens a shared board. The level stores the
  seed and generator version for reproduction.
- A generated board may have more than one valid solution. The server verifies
  that the generated content has at least one solution, and it verifies the
  player's submitted path against the visible rules. It does not require the
  player to find a single canonical answer.

## Difficulty: five measured tiers

The tiers are **Easy, Medium, Hard, Extreme, and Genius**. A board's tier is an
output of the rating, not an input that chooses a shape or size. Easy and
Medium boards can be large; Hard and Genius boards can be small.

The rating uses the **easiest valid route**:

1. Follow forced moves without counting them as thinking.
2. At a step with several legal moves, discard moves that immediately trap a
   square or cut off part of the board.
3. If more than one safe move remains, that is a **think stop**.
4. Keep the route with the fewest think stops. The search also records the
   largest number of safe moves at one stop.

The score is an estimated **playtime in seconds** for an average player, not
the raw think-stop count. It combines the board length, the number of real
think stops on the easiest route, and a small penalty for wide branching:

```text
seconds ≈ cells × 0.55 + thinkStops × 2.5 + max(0, maxChoices - 2) × 1.5
          + max(0, 8 - checkpoints) × 4 - max(0, checkpoints - 8) × 2
```

Each numbered checkpoint is a hint. A board with only the start and end
checkpoints is harder than the same road with regular stops; extra checkpoints
beyond eight make the route easier to follow.

The current bands are:

| Tier | Estimated playtime |
| --- | --- |
| Easy | under 40 s |
| Medium | 40–59 s |
| Hard | 60–84 s |
| Extreme | 85–109 s |
| Genius | 110 s or more |

This is why a board that takes a few minutes to solve is not labelled Hard:
the prediction is based on the easiest route, and the tiers target a
challenging Hard, a long Extreme and a very long Genius. The exact formula and
bands are heuristic; they are calibrated against generated boards and should
be checked against real player times after release. A sample of 300 capped
boards produced all five tiers; the fast rating averaged about 18 ms per board
on the current server. The beam search is not a proof that no easier route
exists; a test-only brute-force enumerator checks it on small boards and
confirms it matches or improves on the ground truth.

Shape, size, checkpoint count, and wall count are **ingredients** the generator
varies:

- Board templates include squares at 6, 7, and 8, rectangles from 4 × 8 up to
  8 × 10, a diamond at 8, an 8 × 10 octagon, an 8 × 10 rectangle with a
  central 2 × 2 hole, and an 8 × 8 L shape.
- Checkpoints are spread along the hidden route; the count varies from 2 up to
  about half the route length depending on the seed. Interior checkpoints do
  not share an edge unless a wall separates them. Existing content is
  normalized by dropping redundant touching checkpoints without changing the
  road.
- Walls are placed on non-route edges, preferring edges near the route. The
  count also varies by seed.

The same seed always produces the same ingredients. The rating then decides
the tier. This is why an 8 × 10 octagon can be Easy and a compact square can be
Genius.

Mobile is the leading experience. Playtesting found that an 8 × 10 board is the
largest comfortable bounding box, so the generator never exceeds 8 columns by
10 rows. The 12 × 12 boards from the first beta were too large on phones. At
8 × 10 the cells stay large enough for reliable tapping and dragging, and the
board still fits in portrait without page scrolling. The board is fitted to the
visible play area in both axes, so a tall 4 × 10 board scales to the available
height instead of the full width. The non-rectangular masks keep the play
surface readable.

These public Zip guides describe the structural knobs and the
forced-move/lookahead distinction:
[Zip Game Unlimited](https://gridpuzzles.app/zip/#how),
[Lofi and Games](https://www.lofiandgames.com/zip), and
[Rating Logic Puzzle Difficulty](https://dl.digra.org/index.php/dl/article/download/615/615),
which discusses constraint propagation and search effort as difficulty
signals.

## Pre-generated seed pools

The platform owns a generic, opt-in rated seed pool. Zip introduced it; the
beta Minesweeper game now reuses it with tier-encoded seeds:

- A game opts in by exposing `generation.rate` and `generation.ratingTiers`.
  Sudoku and Nonograms do not opt in and are unchanged. Games whose board also
  depends on a generation option can add `seedForTier` and `ratingTierKey`;
  Zip does not need them because its seed fully determines the board.
- The server pre-generates seeds and rates each board with the game's rater.
  Rated seeds are stored by game, generator version, seed, tier, score,
  metrics, and shape/size metadata.
- The targets are the **never-played daily reserve** per tier. The worker
  fills that reserve on the game's cron schedule; the approved pool can be
  larger because Quick Play also draws from it. A Quick Play start increments
  the seed's play count and removes it from the daily reserve, so the nightly
  fill tops the reserve back up. The default is `0 3 * * *` with 250 unplayed
  seeds per tier. Admin can change the schedule, enable or disable the
  fill, change targets, and request a fill now; the worker fills in chunks and
  reports approved and daily-ready counts and errors. On the current
  single-node server, filling an empty 250-per-tier reserve takes a few minutes
  of background work; one on-demand draw is sub-second. The nightly schedule
  has ample headroom.
- The platform downloads a tier's seed list on the Quick Play menu (all five
  tiers are prefetched when online), caches it, and picks a random seed from it.
  Multiple players can receive the same board. The generic platform contract
  passes the selected seed to the runtime preparation mode; Zip's runtime
  regenerates that deterministic board in its declared worker.
- If a list is empty, the platform first asks the server for a one-off approved
  draw. If no approved seed is available (offline or empty), the runtime falls
  back to a bundled curated board of the requested tier. That fallback is
  instant and needs neither generation nor grading on the device. The pool is
  still preferred because it is approved and shared.
- Each seed start is reported to the server: Quick Play reports its chosen pool
  seed or local fallback, and Play a seed reports a shared seed. The report
  increments the play count and, for an unrated pasted seed, rates it
  immediately. Reports are queued offline and sent on reconnect.
- A daily challenge reserves one approved seed that **no player has played**
  (`play_count = 0`) for its tier and marks it as challenge-used, so the same
  board is not scheduled twice. The nightly fill tops the daily reserve back up
  to its target. If the pool cannot provide a tier seed, challenge generation
  falls back to the normal generate-and-rate loop instead of failing.
- A pasted seed is assumed to be solvable for the current generator version.
  The seed screen looks up its rating; if the server has already rated it, the
  tier is shown and the result is placed on that tier's leaderboard. If the
  server has not rated it, the client runs the same rater locally and shows the
  tier immediately; the play-start report submits the seed, and the server
  rates it for the leaderboard. If the device is offline, the client rating is
  shown until the report can be delivered. A seed from an unsupported
  generator version is rejected.
- The seed code carries the game, generator version, and seed only. The board
  settings are derived from the seed, so there is no shape/size dropdown to
  desync the shared board.
- The current generator is version 8 and caps generated boards at 8 × 10.
  Stored levels from earlier generator versions remain playable and are
  normalized for checkpoint spacing; their seed codes are not offered for
  sharing. Two-checkpoint boards are rare. Earlier seeds and levels are not
  part of the stable compatibility promise.

## Generation and verification

- Generation is pure and deterministic. The same seed and generator version
  produce the same playable cells, checkpoints, and walls in the browser, on
  the server, and offline.
- A fixed Hamiltonian route is defined for every shape template. The backbite
  move randomises it while preserving a complete path. This guarantees a
  solution and gives each board a different route.
- Checkpoints are spread across the route by bucketing the internal positions;
  the first and last route cells are checkpoints 1 and N.
- Walls are placed on edges that are not part of the hidden route, preferring
  edges next to it. They can close alternate routes but never block the
  verified solution.
- The generator keeps the hidden route as a **proof**. The server's
  `generation.verify` checks that proof with the same path validator used for
  saves. Pack content without a proof falls back to a bounded solver.
- The generator version is 8, the ruleset is 2, and the save format is 2.
  Stored levels from earlier generator versions remain playable; their seed
  codes are not re-shared.
- Seed codes use the platform-owned `AVS1` format with an empty board payload.

## Saves and server validation

- The save is the path itself: an array of cell indices in drawing order, plus
  `undos`, `hints`, elapsed time, completion state, the shared attempt identity
  and optional hint-cooldown timestamps. The cooldown timestamps let Pause freeze
  the seven-second next-step hint cooldown and Resume continue from the same
  remaining time; historical saves without them still load.
- The server validates a prefix against the visible checkpoints, walls,
  playable cells, and start cell. A completed save must use every playable
  cell and end on the last checkpoint. A forged completion, a repeated cell, a
  diagonal step, a wall crossing, a skipped checkpoint, an early finish, or a
  step into a cut-out cell is rejected with a `zip_path_*` or `zip_level_*`
  error.
- The game does not store the hidden route in the level. The server stores the
  visible content. The proof is used for generation verification and is not
  persisted with the level.
- The server rates an unknown generated level with `generation.rate` and
  stores the tier on the level before the result is recorded. The client sends
  the seed and generator version in the shared Quick Play descriptor. A
  generated level is persisted on first sync and then re-used.

## Leaderboards and challenges

- A completed run produces one lower-is-better time result in milliseconds.
  The `aids` payload records hints used for display only, and the declared
  `hintsUsed` presentation fact renders the leaderboard annotation as **Hints
  used: N** only when at least one hint was used. Historical rows without that
  fact keep their stored shape; hints never change rank.
- Boards are grouped by measured tier: `quick:easy`, `quick:medium`,
  `quick:hard`, `quick:extreme`, and `quick:genius`. The previous personal best
  used for celebration is the viewer's active best on the corresponding primary
  board, resolved by the platform and cached for offline starts; a cooldown-
  hidden repeat does not replace the supplied value until it becomes active, and
  the game's own celebration still compares the attempt with the earlier active
  value.
- The exact starting puzzle (playable cells, checkpoints, and walls) is the
  30-day cooldown key. Repeating the same puzzle inside the window is saved as
  a cooldown result and hidden, the same as for other games.
- The result seed code is the platform `AVS1` code, so a leaderboard seed chip
  opens the same board through **Play a seed**.
- Zip declares `generation` and `leaderboard`, so the platform derives it as
  challenge-capable. Since Zip left beta it is also available for production
  daily-challenge selection; an existing stored rotation changes only when an
  admin selects it. The challenge option groups are `tier` with the five
  difficulty choices and the boolean `zipHints` and `zipTimer` rule groups.
  Admins enable one or more difficulties with checkmarks and combine them with
  hints and timer settings; the player's account preferences do not override
  the chosen challenge rules. The challenge **picks an approved seed that no
  player has played** from the pool for the selected tier; it does not generate
  and rate candidates on the spot. The
  pool reservation is atomic and marks the seed challenge-used. If the tier has
  no never-played seed left, preparation fails and Admin should fill the pool. A
  Hard challenge therefore means exactly the same tier as a Hard Quick Play
  board.
- Leaving beta clears every Zip leaderboard submission posted during the beta
  period through migration 035, including challenge results. Completions, saves
  and published levels remain in history.

## UX and accessibility

- The board is a keyboard-focusable group with a simple outline for keyboard
  focus; it does not glow around every tile.
  Arrow keys extend; Backspace/Delete steps back; R requests the platform Reset
  confirmation. Pause/Resume and Reset use the platform-owned gameplay shell and
  controls; the runtime keeps its board, line, walls and checkpoints stationary.
- The board announces the checkpoint positions and the next checkpoint to
  screen readers. The move feedback is a live region.
- Reader mode uses the same geometry with monochrome tiles and high-contrast
  text.
- The drag rule is intentionally different from a simple "tap any earlier
  cell" rule: it protects a long drag from accidentally cutting the line.

## Compatibility and non-goals

- No packs or pack levels. Empty pack schemas are supplied only because the
  shared contract requires them. The library hero announces Zip through a
  featured slide; it is not a pack or an authoring surface.
- No lives, daily puzzle countdown, sound, or haptics.
- No walls placed by the player and no hand-authored levels. Future versions
  can add built-in packs once the game has a level format and verification flow
  that can consume a stored solution proof. Authoring is not part of the
  platform.
- The pre-generated pool is generic; a future game can opt in by exposing the
  rating hook. The same shared rating code can back a client fallback, so other
  games can use the same hybrid pattern. Nonograms and Sudoku stay on their
  existing generation paths.
- Future generation or rule changes must bump the generator or rules version.
  There is no cross-version seed compatibility before release.

## Verification scenarios

- Open Quick Play and confirm the five tiers, the described shape/size
  variation, and a board start from the pre-generated list.
- Disable or empty the pool and confirm Quick Play falls back to a locally
  generated and rated board of the requested tier within the five-second
  budget.
- Rate generated boards across a large sample; confirm all five tiers appear
  and the fast rating matches brute force on small boards.
- Confirm no generated board exceeds 8 × 10, and that Easy can be an 8 × 10
  octagon or an L while Hard can be a small square.
- Draw a prefix, reload, and resume the same line and elapsed time.
- Drag back along the exact route; confirm it erases. Drag sideways onto an
  earlier point; confirm it does not truncate. Release, tap the earlier point;
  confirm it truncates there.
- Open a shared seed that the server has rated; confirm the tier appears and
  the result posts to that tier board. Open an unrated seed; confirm the
  play-start report rates it.
- Fill the pool from Admin, confirm approved/daily-ready counts, targets,
  schedule and the next run, and confirm a client receives a seed for each
  tier.
- Prepare a Zip daily challenge and confirm it consumes one never-played seed
  from the selected tier and never reuses that seed for another challenge.
- Complete a board, confirm the shared Aviarium result sheet, posted time,
  new-best behavior, and the leaderboard comparison row.
- Pause during a hint cooldown and confirm the fill freezes in place; Resume
  continues from the same remaining time. Reset from the platform top bar and
  confirm the same attempt, elapsed time and hint count remain. In test mode,
  Auto Solve completes the board and opens the result sheet; New game starts a
  fresh board at the same measured tier. Reopen an installed Zip package offline
  and resume its saved line.
- Check the Nonograms theme in light, dark, and reader mode to confirm it is
  unchanged by the Zip theme additions.
