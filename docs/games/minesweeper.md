# Minesweeper

Status: beta. This document records the product, gameplay, and compatibility
decisions for the game. Platform-wide rules are in
[rules for adding a game](../new-game-rules.md).

## Identity

- Public title: **Minesweeper**.
- Game id: `minesweeper`. Route: `/games/minesweeper`.
- Package: `@aviarium/game-minesweeper`.
- Theme class: `minesweeper-theme`.
- Input: keyboard, pointer, touch. E-reader: supported.
- The game is a full Library game with card art, a four-column app icon, game
  menu, Continue, History, leaderboards, an interactive guide, offline
  install, pre-generated rated seed pools, and a beta-only featured Library
  slide. It has no packs or authoring surface.
- Gameplay, level preparation and the guide demonstration run in the isolated
  runtime package at `packages/game-minesweeper/runtime/`. Aviarium supplies the
  top bar, Pause/Resume, Share, result sheet, dialogs, menus and navigation.
  The browser implementation is entirely the runtime package.
- The game is in **beta**: the shared `beta` metadata flag is set. Beta games
  are opt-in, so accounts that have not enabled **Show beta games** do not see
  it on browse surfaces. Direct links still work.

## Featured hero

- The Library carousel has one Minesweeper slide, marked **New in Aviarium**,
  with the copy “Read the clues. Flag the mines. Clear the board.”, the
  **Explore Minesweeper** action, and the Penpot flying-Ember artwork.
- The slide is beta-only: it is filtered out while **Show beta games** is off,
  and it can be dismissed like the other featured slides.
- The desktop art and its mobile crop live in
  `packages/game-minesweeper/art/minesweeper-hero-*.png`; light and dark variants are
  selected by the app theme.

## Player-facing rules

- Five fixed board presets, using the same ladder as Sudoku:
  - **Easy**: 9 × 9 with 10 mines.
  - **Medium**: 16 × 16 with 40 mines.
  - **Hard**: 20 × 16 with 60 mines.
  - **Extreme**: 30 × 16 with 99 mines.
  - **Genius**: 30 × 20 with 140 mines.
- Reveal a cell to open it. A number counts the mines in the eight surrounding
  cells. A blank cell has no adjacent mines and opens its neighbours in the
  same reveal (flood fill). Flagging is optional.
- The first reveal is always safe. The game clears a 3 × 3 area around the
  chosen cell; any mine inside that area is relocated to a free cell outside
  it before the reveal. The transformation is deterministic from the seed,
  difficulty, generator version, and clicked cell.
- Flags are notes. A wrong flag does not end the run. The mine counter shows
  the preset mine count minus the placed flags and may go negative.
- **Chord**: open a revealed number whose adjacent flags equal its number to
  reveal every other hidden neighbour at once. A chord can still hit a mine.
- The run ends in one of two ways:
  - Every non-mine cell is revealed: a **win**, with a completed attempt and a
    fastest-time result.
  - A mine is revealed: a **loss**. The board reveals the mines and the run is
    not ranked. A loss is finished but does not count as a completed attempt;
    see [the save section](#save-replay-and-validation).
- There is no Reset or Restart control. A new game creates a new seed from the
  result sheet and Quick Play. The first reveal starts the timer.
- The timer starts at the first reveal, not when the menu opens. It runs only
  while the player is actively on the game screen and can be paused with the
  platform **Pause** control in the top bar. It also pauses automatically when
  the tab is hidden or the window loses focus, and it does not resume until the
  player chooses **Resume**. Time while paused is not counted. The shared
  platform records `elapsedMs`; the game shows it in the shared header and the
  shared result sheet.

## Difficulty and rating

Minesweeper does not treat board size and mine count as the whole story.
Community measurements show that 3BV (the minimum number of left clicks with
flags free), opening structure and the need to guess explain a large part of
the experience. On random boards with a safe 3 × 3 first click, roughly 81% of
Beginner, 54% of Intermediate and only 4.5% of Expert boards can be solved
without a guess; 3BV per cell is also a standard workload measure. Solver-led
games such as Sapper rate a board by the hardest technique it needs, not just
its density. The rating here follows that evidence.

### Features

For the board as it looks after a safe centre first click, `analyzeMinesweeperBoard`
computes:

- **Mine density** (`mines / cells`).
- **3BV per cell**: openings plus numbered cells that no opening reaches,
  divided by the area. This is the standard click-workload measure.
- **First opening size**: how many cells the safe centre reveal opens.
- **Forced guesses**: a deterministic solver applies single-point rules, the
  1-2-1-style subset rule, and the global mine count. When no local rule
  applies, it counts one guess and takes a known-safe frontier cell. The
  solver reports its hardest technique: `single`, `subset`, or `guess`.
- **Mine clustering**: the fraction of mines that touch another mine. This is
  the user-visible proximity factor; it has a small weight because 3BV and
  guesses already capture most of its effect.
- **Board area**, normalised on a log scale.

The raw weighted score is lifted with a mild power curve so the easiest playable
boards do not read as zero, then mapped to 0–100. Bands:

| State | Board | Density | Typical rating |
| --- | --- | --- | --- |
| Easy | 9 × 9, 10 mines | 12.3% | 1–25 |
| Medium | 16 × 16, 40 mines | 15.6% | 35–57 |
| Hard | 20 × 16, 60 mines | 18.8% | 58–69 |
| Extreme | 30 × 16, 99 mines | 20.6% | 73–87 |
| Genius | 30 × 20, 140 mines | 23.3% | 87–100 |

The five states are the Sudoku ladder. For each requested state the generator
tries up to 12 deterministic candidate layouts (the same seed with distinct
salts) and stops at the first one whose calculated band matches the requested
state. If none match, it keeps the closest band. The score and features are
stored with the level for the server-rated seed pool; the player sees the
difficulty state, not the internal numeric score. The rating is an estimate of
board difficulty, not a guarantee about one player's luck.

References:
[3BV and no-guess statistics](https://play-minesweeper.games/stats/),
[3BV explanation](https://play-minesweeper.games/3bv/),
[openings, numbers and 3BV](https://github.com/putianyi889/Minesweeper-makes-me-happy/wiki/%E6%89%AB%E9%9B%B7%E5%9B%BE%E7%9A%84%E7%BB%93%E6%9E%84%E4%BB%A5%E5%8F%8A%E5%BD%B1%E5%93%8D%E9%9A%BE%E5%BA%A6%E7%9A%84%E5%9B%A0%E7%B4%A0%E5%88%86%E6%9E%90/d446e396682c37167c3fae4e90383caec3e1b663),
and [Sapper's solver-rated boards](https://apps.apple.com/kr/app/sapper-no-guess-minesweeper/id6815673391?l=en-GB).

## Seed and generation

- `generatorVersion` is 3. The seed, difficulty, and version reproduce the
  canonical mine layout and the selected rating candidate on the browser, the
  server, and offline.
- Generation shuffles all cells with a deterministic 32-bit RNG and takes the
  first `mineCount`. Canonical mine cells are sorted for stable serialization.
- The opening relocation is a second deterministic step. It removes mines from
  the clicked 3 × 3 area and adds the same number of mines from a shuffled list
  of free cells outside that area. The save stores the resulting layout so the
  board can be rendered immediately; the server repeats the relocation and
  rejects a snapshot that does not match.
- The level stores `{ width, height, mineCount, mines }` plus the rating
  (`difficultyScore`, `difficultyBand`, `threeBv`, `openings`, `guesses`,
  `technique`) as its content. The save repeats the board settings for quick
  display and validation.
- The game seed code is `MSW<version>-<difficulty>-<seed>`. The platform's
  `AVS1.` seed screen remains the normal sharing path; its board payload is the
  difficulty key. Changing the difficulty changes the board.
- A pool/local seed carries its own tier as a one-letter prefix: `e.`, `m.`,
  `h.`, `x.`, `g.` for Easy through Genius. This is necessary because the
  platform seed table has one seed column, while a Minesweeper board also
  depends on the selected preset. A raw seed is normalized with the selected
  tier before generation and before a seed-play report, so the server rates the
  exact same board. For example, `MSW3-easy-e.<nonce>`.
- A generated level id is `minesweeper-quick-<hash>` and includes the
  normalized seed, difficulty, and generator version in the hash.

## Rated seed pools

Minesweeper opts into the same platform pool as Zip:

- `generation.rate` returns the board's calculated tier, score, and metrics;
  `generation.ratingTiers` is `easy`, `medium`, `hard`, `extreme`, `genius`.
- `generation.seedForTier` builds the tier-prefixed pool seed, and
  `generation.ratingTierKey: 'difficulty'` lets a challenge request a tier
  through the existing `difficulty` option group.
- The server worker pre-generates and verifies boards into
  `game_seed_ratings`, keeps a never-played daily reserve per tier, and
  exposes the standard seed-pool list/draw/report routes and admin settings.
  No Minesweeper-specific table, route, or scheduler is added.
- The platform Quick Play menu warms all five tier lists, picks an approved
  seed and passes it to the runtime through the existing seed-review input. The
  prepared level uses the same materialized board identity as the server, and
  the platform reports the play so usage counts and the daily reserve stay
  accurate.
- If no approved pool seed is reachable, the runtime generates a fresh
  tier-prefixed seed and keeps the closest measured band when none of its few
  candidate seeds reaches the requested tier. The platform reports that local
  play and the server validates the resulting save. On this development machine,
  30-sample means for a full tier search were Easy 1.3 ms, Medium 5.0 ms, Hard
  12.0 ms, Extreme 21.3 ms and Genius 40.6 ms, so an S24-class phone has
  comfortable headroom; the pool is preferred because it is instant, approved,
  and shared.
- The platform Play Seed screen prepares the code in the runtime, shows the
  prepared level's board difficulty and reports the shared play so the server
  can rate it for the leaderboard.
- Daily challenges draw an approved, never-played seed for the selected tier
  when the pool is available. The generic challenge fallback still generates
  and rates locally if the pool cannot provide a seed. Beta games are included
  in test-mode challenges and excluded from production challenges.

## Save, replay, and validation

- The save stores one encoded action per meaningful input:
  - `cell` for a reveal.
  - `area + cell` for a flag toggle.
  - `2 * area + cell` for a chord.
- It also stores the derived snapshot (`firstClick`, `mines`, `revealed`,
  `flags`, `exploded`, `won`) for immediate rendering on resume.
- Server validation replays every move from the level's canonical layout,
  including the first-click relocation, and requires the final snapshot and
  finish state to match exactly. Invalid moves, a forged snapshot, a mine
  revealed without ending the run, or a win that does not clear every safe cell
  are rejected.
- A completed attempt is a win. A loss is an ended, non-completed attempt:
  `ended: true`, `resumable: false` and `completed: false`. The platform uses
  those generic fields, not game-owned lives, to close the attempt without
  posting a leaderboard result; a daily challenge closes without a ranking. A
  loss still cannot leak its time onto a fastest-time board.
- Time is not part of server validation, as with the other time games. The
  server verifies the board and the finish state; the player's browser reports
  active elapsed time.

## Results and leaderboards

- One time result per **winning** attempt: `unit = 'ms'`, lower is better.
- One Quick Play board per difficulty: `quick:easy`, `quick:medium`,
  `quick:hard`, `quick:extreme`, `quick:genius`. The board preset and mine count
  are fixed for each state, so board size is not a separate leaderboard
  category; all five cards are titled by difficulty.
- `puzzleContent` includes the seed, generator version, difficulty, and
  canonical mines. The 30-day cooldown is per exact puzzle.
- The seed code is stored with the result. The leaderboard's exact-board play
  action opens the saved level.
- The result `aids` record difficulty, width, height, mine count, cleared safe
  cells, flags, action count, rating, 3BV and guess count. The numeric rating
  stays internal. The completion presentation fact `Flags` carries the flag
  count, and shared leaderboard rows render it as `Flags: N`; historical rows
  without the fact keep their stored shape, and the former "No flags" leaderboard
  wording is replaced by the declared fact.
- The platform supplies the viewer's active best on the primary leaderboard
  board for runtime init and caches it for offline starts. The shared "Your
  best" strip and leaderboard use the same source and handle ranking, ties,
  moderation, and avatars.

## Daily challenges

Minesweeper declares `generation` and `leaderboard`, so the platform derives it
as challenge-capable. It is not added to the default rotation: the rotation is
stored in `challenge_series.game_selections`.

- Beta games are excluded from production daily challenge selection and
  scheduling; test mode includes them for testing.
- The challenge option group is a single-choice difficulty selection with
  Medium as the default.
- A challenge uses the normal generator and save validation. In test mode it
  can reserve a tier-encoded seed from the rated pool.
- A win posts the challenge result and the matching general difficulty board
  through the platform's existing duality.
- A loss closes the challenge attempt without a result.
- A closed-day replay is a normal generated game and posts to the general
  board.

## Theme and art

- Ember palette: pale lavender page, cream cards, deep plum frame, lavender-
  purple hidden cells, near-white revealed cells, and coral flags. Numbers are
  blue, green, red, violet, orange, teal, ink, and brown; the number itself, not
  the color, carries the meaning.
- Dark theme uses a deep aubergine page, plum cards, lighter purple hidden
  cells, near-black revealed cells, warm off-white text, and brighter numbers.
- Reader mode is grayscale and high contrast: hidden and revealed cells use
  borders and shapes, numbers and symbols remain visible, and flag and mine
  icons are solid ink. Decorative motion is removed and reduced motion is
  respected.
- The mascot is **Ember**, a coral-and-orange cockatoo with a violet wing and a
  cream face. The Library card art shows Ember peeking around a tilted board;
  the four-column icon shows Ember beside a flag. Ember also appears in the
  game menu and Library preview. The win and loss/game-over result sheets do
  not show a mascot. The Ember art is the current visual design and may be
  refined manually without changing the game contract.
### The mobile board

The larger boards are 30 columns wide. A phone cannot show 30 columns at a
finger-sized cell, so a plain fit-to-width layout produces a narrow, fiddly
strip. The established mobile Minesweeper apps keep cells usable and make the
board navigable instead:

- [Minesweeper X](https://apps.apple.com/na/app/minesweeper-x-classic-reboot/id444449278)
  uses tap to reveal, tap-and-hold to flag, drag to move the board, auto-scroll
  after touches, 1×/2×/3× zoom modes, and a quick overview for large boards.
- [Minesweeper by negfeed](https://apps.apple.com/eg/app/minesweeper-by-negfeed/id6761509618)
  adds a minimap for large boards, auto-zoom at the start, and smart auto-pan that
  follows the action after cascades.
- [The Clean One](https://www.appinn.com/minesweeper-the-clean-one/) uses tap,
  long-press or a flag-mode toggle, and dragging a board that is larger than
  the screen.
- [Antimine](https://github.com/lucasnlm/antimine-android) offers several
  control styles and a zoom-out view.

Minesweeper mimics the common parts:

- Boards that can show fingertip-sized cells use the fitted cell size.
  Wider boards keep a comfortable 38 px cell on touch screens instead of
  shrinking every cell into a narrow strip.
- The board is dragged to move it. Browser scrollbars are hidden so it reads
  as a pannable board rather than a scroll box. The page itself never scrolls.
- A **Fit board** toggle shows the whole board when the player wants an
  overview, then returns to comfortable cells.
- A tappable **overview/minimap** shows the whole board and the current
  viewport, and jumps the board to a tapped or dragged location.
- The view auto-pans toward the last action when the action lands near the
  edge, so cascades do not disappear off-screen.
- A two-state Fit/Comfortable zoom is used instead of pinch-zoom: a drag never
  competes with a tap, a long-press flag, or a chord.

The layout works in portrait and landscape. On a tablet or desktop, the board
usually fits at a comfortable size, so the Fit control and overview only appear
when the board actually overflows.

## Screens and interactions

- **Game menu**: Continue, Quick Play with a remembered difficulty, Play a
  seed, Leaderboards, History, and How to play. No packs.
- **Play screen**: shared game-name header with the mode and difficulty
  context, Mines left in the score slot and Time. The board fills the space
  between the header and the controls. The controls underneath it are Flag mode,
  Fit board when the board is larger than the view, and the overview/minimap.
  The platform top bar owns Back, Auto Solve in test environments, Share and
  Pause/Resume; there is no Reset control. Pausing uses the platform paused
  state. There is no helper paragraph under the board.
- **Pointer and touch**: click or tap to reveal; right-click or long-press to
  flag; tapping a revealed number chords it. Flag mode makes every tap toggle a
  flag.
- **Keyboard**: arrow keys move a visible focus cursor; Space or Enter reveals;
  F toggles a flag; C chords; P pauses or resumes; Escape leaves the game. The
  board has a roving tabindex and a labelled grid role. State changes are
  announced through a polite live region.
- **Result sheet**: the shared Aviarium result sheet shows Board cleared! or
  Mine hit! and the time. It adds no flags, moves, or difficulty metrics. A win
  offers **New game**, **Back to menu**, and **Leaderboard**. A loss is a game
  over: it does not celebrate, does not rank, and has no leaderboard action. X
  closes the dark modal layer and leaves the compact score while the revealed
  board and header controls can be inspected. The difficulty is not an extra
  score on the sheet; the leaderboard identifies the board.
- **Reset**: Minesweeper offers no Reset control or keyboard reset. Daily
  challenges and closed-challenge replays keep the platform's non-resettable
  attempt semantics.
- **Test mode**: the platform top bar offers **Auto solve**, which reveals
  every safe cell from the current state (including unflagging safe flags and
  making the first safe reveal when needed), commits a normal winning save, and
  posts it through the normal leaderboard path. It is hidden for non-test
  accounts.
- **History**: winning runs with the cleared time and a replay action. Losses
  are deliberately absent because they are not completed attempts.

## Non-goals and compatibility

- No custom board sizes, no no-guess generation guarantee, no first-click
  opening-choice screen, and no pack levels in the beta.
- No second result type. A future fastest-2048-style second board would be a
  platform capability, not a game hack.
- Old saves and seed codes keep their generator version. Generation changes
  require a new version and must not change the meaning of an existing seed.
- Losses use the generic `ended`/`resumable` attempt fields. The game keeps its
  own `lives: 0` state for its board semantics; the platform does not interpret
  it.

## Verification scenarios

- Start Easy, Medium, Hard, Extreme, and Genius games and confirm the mine
  count and game header. Board dimensions are an implementation detail of the
  selected preset, not a leaderboard category.
- Reveal a first cell and confirm the 3 × 3 area is safe; reload and resume the
  same board, flags, and visible time.
- Flag a cell, use Flag mode, long-press on a touch device, and confirm the
  mine counter.
- Flag a number's mines and chord it; confirm the hidden neighbours open.
- Reveal a mine, confirm every mine is shown, the loss is not ranked, the run
  is absent from Continue and History, and a daily challenge closes without a
  result.
- Win a board, confirm the result sheet, rating, standings, the matching
  difficulty board, the `Flags: N` annotation, the seed code, and the
  exact-board play action.
- Replay the same exact seed inside 30 days and confirm the cooldown behavior.
- Play with keyboard only, touch only, reader mode, reduced motion, and at
  320 px, 390 px, tablet, desktop, and ultrawide widths. On a phone, confirm
  the Extreme/Genius boards keep comfortable cells, drag without page
  scrolling, show the overview/minimap, toggle Fit board, and auto-pan to edge
  actions.
- Long-press a hidden cell on a touch device: exactly one flag appears and it
  stays until the next action. Right-click on a mouse does the same.
- Check the admin **Seed pools** panel lists Minesweeper with all five tiers;
  request a fill and confirm approved/unplayed counts rise. Then start a Quick
  Play board and confirm its seed is in the pool.
- Open a shared tier-prefixed seed; confirm the prepared level shows its board
  difficulty and that the server records the play.
- In test mode, open a game and use **Auto solve** in the top bar; confirm it
  wins, posts a result, and the result sheet shows the run. Start from a board
  with a first reveal and a flag as well.
- Open How to play from the game menu, reveal the example, flag a cell, and
  reset the example in the isolated guide frame. Check the Dutch copy.
- Open the game directly while beta games are hidden and confirm it still
  loads.
