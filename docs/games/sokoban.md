# Sokoban

Sokoban is a standalone Quick Play-only beta game. It uses the classic
push-only rules: one player, equal counts of boxes and targets, one-square
cardinal movement, and a box that moves exactly one square when the player
walks into it and the square beyond is free. Boxes are never pulled.

## Identity and presentation

- Game id: `sokoban`; title: **Sokoban**; `beta: true`.
- Original theme: **Galah Meadow**. A pink galah pushes eggs into woven nests.
  The board is a dense meadow frame around warm clay tiles; eggs, nests and the
  galah are the supplied Penpot artwork. Light and dark palettes live in
  [`sokoban.css`](../../packages/game-sokoban/runtime/sokoban.css), with the meadow frames in
  [`packages/game-sokoban/art/sokoban/`](../../packages/game-sokoban/art/sokoban/).
- The presentation calls the game's boxes **eggs** and its targets **nests**;
  the shared rules and save data keep the renderer-neutral `boxes` and
  `targets` names.
- The Penpot artwork is used by role: `sokoban-mascot.png` for the menu mascot,
  `sokoban-banner-light/dark.png` for the Library cards, the
  `sokoban-hero-*` assets for the Library hero, and
  `app-icons/sokoban.png`/`sokoban-dark.png` for the square app icons. The
  board, eggs, nests and play Galah come from the Penpot meadow assets; the
  app icon is not reused as the menu, card or hero illustration.
- Inputs: keyboard arrows/WASD, on-screen direction buttons, and one-swipe
  movement anywhere in the play surface, including over the controls and
  buttons. Undo and Reset are always visible. On phones the D-pad is centered
  with the Undo/Reset row centered below it; the play surface disables browser
  panning and zoom so a swipe over a control is delivered instead of being
  cancelled by the browser. A swipe submits one movement regardless of gesture
  length. The board and the surrounding play surface both track the gesture on
  the document, so a swipe that starts on the board and leaves it, or starts
  over a control, still completes; neither relies on pointer capture. The play
  surface has no idle or in-play
  feedback line; the board, animation and result screens carry the feedback.
- The play surface fits from phone portrait through ultrawide desktop without
  page scrolling. The visible board is at most 10 squares wide including its
  wall columns, leaving at most 8 playable squares per row. Reader mode is
  grayscale with shape and border cues.
- The Galah walk cycle uses the supplied 24-pose sprite sheet: four directions,
  with a 350 ms contact-push slide (165 ms for a walk and 135 ms for a blocked
  push) from the supplied preview, and an idle breath every 333 ms. Movement
  uses a continuous ease-in-out slide with no mid-push hold; the Galah reaches
  the egg before the egg starts its contact-push slide, so the egg is pushed
  from the board instead of floating ahead of the bird. Nests settle when
  filled. The current Penpot
  Galah colors are applied by theme: the light-mode beak is darker and the
  dark-mode feet are lighter. Interior walls use the blocked-push hedge clump from the How-to-play
  frame: isolated walls keep a full leafy edge, while walls touching the outer
  hedge are drawn as a single clump attached to it. Nest rims stay clipped
  inside their cells and above the wall layer.
  Motion is disabled by `prefers-reduced-motion`.
- When the last egg lands, the board finishes the 350 ms movement and egg/nest
  settle, then waits 300 ms before the result overlay opens.

## Rules and saves

- Movement is one square at a time. A push needs the player directly behind
  the box and a walkable, empty square beyond it. A blocked push moves neither
  the box nor the player.
- The puzzle is complete when every box is on a target.
- The save stores `history`, the complete list of accepted player steps, plus
  `undos`. Eggs use stable identities through that history so a pushed egg
  slides from square to square instead of fading out and in; the Galah faces
  the direction of travel. The server replays the history from the level start,
  so every push proves the player could reach the square behind the egg. A
  completed save must end solved; an unsolved save cannot be marked complete.
- Undo removes the last step and increments `undos`; reset clears the history
  but keeps the attempt and its elapsed time. A solved attempt is completed
  and is not resumable.
- Result data records `moves`, `pushes`, `walking`, `undos`, difficulty, size
  and targets in `aids`. The leaderboard ranks completed runs by active solve
  time (`ms`, lower is better). The shared Aviarium result sheet shows only the
  time during the celebration, then expands at the animation's handoff point to
  show Moves and Undos plus the platform actions. The previous personal best
  used for celebration is the viewer's active best on the primary leaderboard
  board, resolved by the platform and cached for offline starts. Pushes stay in
  the result data but are not shown on the sheet. There is no game-owned result
  panel or save-status line.

## Generation

`packages/game-sokoban/src/generator.ts` builds a deterministic puzzle from
`(seed, difficulty, generatorVersion)`:

1. Build a connected room/maze layout for the tier. Easy is an open 6×6 room;
   later tiers add space, pillars and short walls.
2. Choose spaced targets, place boxes on them, and choose a player start.
3. Run a **reverse chain scramble**: pull boxes off their targets along clear
   corridors, then expand the reverse pushes into a legal forward history.
   Every accepted candidate has a verified forward solution.
4. Reject a start that is already solved, a board with unequal boxes and
   targets, a disconnected board, or a board whose fixed-budget batches cannot
   reach the requested tier.
5. Replay the forward solution to prove every step, then measure the starting
   board.

Generation is fixed-work: fixed attempt counts, deterministic retry batches,
and no wall-clock budget. It never uses wall-clock time to decide
a board. The same seed, tier and `generatorVersion` reproduce the same board,
solution and rating in the browser, server and offline.

The public **tier** comes from the starting board only, so it cannot depend on
the generator's scramble:

| Tier | Boxes | Assignment lower bound |
| --- | --- | --- |
| Easy | 2–3 | ≤ 6 |
| Medium | 2–3 | ≥ 7 |
| Hard | 4 | ≥ 8 |
| Extreme | 5 | ≥ 14 |
| Genius | 6 | ≥ 20 |

The assignment lower bound is the minimum-cost Manhattan assignment of boxes
to targets: a lower bound on the pushes any solution needs. If a board falls
below its box-count guardrail it drops a tier (for example, a five-box board
with a lower bound below 14 is Hard). Corridor pressure and the
verified solution's length, interaction and counterintuitive-push counts are
reported only as evidence. Walking distance is reported separately and is
never part of the score or tier.

Every candidate is validated by replaying a legal forward solution, including
the player's ability to reach the square behind each push. The game's
`verify` hook also replays the generator proof; stored generated levels carry
their seed, generator version and difficulty.

## Difficulty evidence

Run `node --import tsx packages/game-sokoban/scripts/evidence.ts` to reproduce this table.
`lower` is the start-state assignment lower bound; `verified` is the generator
solution's push count (an upper bound); `optimal` is an exhaustive A* result
for the representative seed `sokoban-evidence-0`.

| Tier | Size | Boxes | Lower | Verified pushes | Optimal pushes | Complexity |
| --- | --- | --- | --- | --- | --- | --- |
| Easy | 6×7 | 2 | 3 | 3 | 3 | 3 |
| Medium | 8×7 | 3 | 8 | 10 | 8 | 12 |
| Hard | 9×8 | 4 | 9 | 17 | 9 | 17 |
| Extreme | 9×10 | 5 | 16 | 26 | 16 | 28 |
| Genius | 10×12 | 6 | 27 | 35 | 29 | 43 |

Representative boards:

```text
Easy 6x7          Medium 8x7         Hard 9x8
######            ########           #########
#    #            #. . $@#           ##. @$  #
#.   #            #      #           ##    $. #
#    #            # $$  .#           #       #
#$   #            #   #  #           #     . #
#@$. #            #  #   #           ##    $ #
######            ########           # .   $ #
                                      #########

Extreme 9x10                   Genius 10x12
#########                      ##########
#.    $+#                      #.     $@#
#      $#                      #   $  #$#
#       #                      #$       #
#.    $ #                      #   $ .  #
#  .    #                      #        #
#       #                      #   .    #
#$ $    #                      #        #
#      .#                      #        #
#########                      #     $ .#
                               #.  .    #
                               ##########
```

The five-seed calibration table used for each tier is reproducible with the
same script. Samples from the current generator:

| Tier | Sizes | Boxes | Lower bound range | Verified pushes |
| --- | --- | --- | --- | --- |
| Easy | 6×6, 6×7, 7×6 | 2–3 | 3–5 | 3–5 |
| Medium | 7×7, 7×8, 8×7 | 3 | 7–8 | 10–13 |
| Hard | 8×8, 8×9, 9×8 | 4 | 9–12 | 12–17 |
| Extreme | 9×10, 10×10, 10×11 | 5 | 16–17 | 22–34 |
| Genius | 10×10, 10×11, 10×12 | 6 | 20–27 | 32–44 |

The optimal A* result is at or just above the lower bound in these samples,
which is why the lower bound plus box count is a useful, scramble-independent
tier signal. The generator's verified solution can be longer than optimal; it
proves solvability and is recorded as a result statistic, not as the difficulty
label.

## Startup estimate

Generation is local: deterministic and small enough that no server seed pool
is needed. In Node on the development host, over 1,000 seeds per tier:

| Tier | Median | p95 | Max |
| --- | --- | --- | --- |
| Easy | 0.2 ms | 0.5 ms | 5 ms |
| Medium | 2.3 ms | 9.5 ms | 18 ms |
| Hard | 1.2 ms | 4.5 ms | 9 ms |
| Extreme | 2.6 ms | 8.7 ms | 26 ms |
| Genius | 5.4 ms | 19.5 ms | 62 ms |

A Playwright run on the built app with Chrome CPU throttled 6× measured
pressing **Start puzzle** to a visible, playable board at **0.27–0.51 s**
across all five tiers (five runs per tier). Applying a further conservative
Safari/iPhone factor still leaves the estimate well under the two-second
budget. The game therefore generates locally and does not opt into a seed
pool.

## Shared seed-pool gap

Aviarium's rated seed pool is keyed by game + generator version + tier and its
worker generates with `generation.options.defaults`. It has no options
dimension. Sokoban's difficulty changes generated content
(`{ difficulty }`), so a pool that served all tiers would need an
option-keyed pool and a seed/board setting that reproduces the option, not just
the measured tier. Because local generation is under the startup budget, this
game does not expose `generation.rate` and does not use the shared pool. This
is a shared gap for any future game whose generation has multiple content
settings: the pool key must include those generation options (and exclude
timer, hints and other play-only options).

## Daily challenges

The game declares `generation` and `leaderboard`, so it is challenge-capable.
`meta.beta` keeps it out of the production daily rotation; a
`TEST_ENVIRONMENT=true` instance can select it through the normal challenge
settings, including the difficulty option group. No new scheduler, route or
rotation entry was added. Challenge results use the same elapsed-time result
and record moves, pushes and undos in `aids`.

## Verification

Automated:

- `packages/game-sokoban/src/game.test.ts`: determinism, all five tiers,
  equal boxes/targets, no start solved, legal forward proof, save replay,
  forged-move rejection, completion consistency, result statistics, challenge
  generation and path-independent tier rating.
- `apps/server/src/sokoban-game.test.ts`: server registry/challenge
  capability, beta production exclusion, challenge generation/record, server
  save validation, leaderboard recording and generated-level resolution.
- Browser checks used the LAN preview: Library hero slide, library card, menu,
  all five tiers,
  keyboard/D-pad/swipe, undo/reset, resume, seed replay, result overlay,
  leaderboard, Daily Challenge
  start/completion, reader mode, Dutch localization, and viewport fit at
  390×844, 360×800, 320×568, 844×390, 768×1024 and 1280×800.

Manual:

1. Open **Library → Sokoban**, start Easy, push an egg with arrows, the D-pad
   and a swipe. Confirm one swipe is one move, including a swipe that starts on
   a D-pad, Undo or Reset button. Confirm the egg slides and settles, the nest
   settles when filled, and the Galah turns to face each movement direction
   and stops its walk cycle exactly when the slide ends. Check that an interior
   wall uses the same foliage as the outer meadow frame.
2. Leave and resume from Continue; confirm the move count, board state, and
   that the resume title shows only the difficulty.
3. Enable beta games if needed, open the Library hero and select **Sokoban**;
   confirm the meadow scene and Explore action. Open **How to play**, confirm
   the one-line intro and the three illustrated cards, then perform the legal
   push, blocked push and undo examples.
4. Open **Play a seed**, paste a copied code, and confirm the same board and
   difficulty. Edit the difficulty and confirm the board changes. Confirm
   generated and pack boards are at most 10 content columns wide and no
   row has more than 8 playable squares.
5. Complete a puzzle, confirm the final egg/nest animation finishes and the
   overlay starts with only the time during the celebration. After the
   celebration and 0.5 s, confirm the card expands upward to show Moves, Undos,
   standings and actions, with no Pushes row and no save-status line.
6. In test mode, enable Sokoban in Daily Challenges and start the slot; confirm
   the board, timer, completion and standings.
