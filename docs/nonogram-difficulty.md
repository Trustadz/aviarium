# Nonogram difficulty and generation

This document records the design of the monochrome Classic Nonogram difficulty
engine. The newer Color board, Color Quick Play and the shared hints/packs are
preserved as they are; this engine owns how Classic Quick Play and daily
challenges choose and rate a board. Color Quick Play keeps its own generator,
size control and palette.

## Difficulty levels (Classic)

| Level | Label | Board sizes | Required technique |
|---:|---|---|---|
| 1 | Easy | 5 × 5 | tier 1 |
| 2 | Medium | 10 × 10 | tier 2 |
| 3 | Hard | 10 × 10 or 15 × 15 | tier 3 |
| 4 | Extreme | 15 × 15 | tier 3-4 |
| 5 | Genius | 15 × 15 | tier 4 |

The size is part of the Classic difficulty profile, never a separate Classic Quick Play setting.
The grader still accepts any rectangular board up to 30 × 30 and never assumes
the size alone decides the level.

## Solver

Cells use the player's 0/1/2 representation (0 unknown, 1 filled, 2 marked
empty). The research notation -1/1/0 maps to the same three states.

`difficulty/line.ts` analyses a line exactly with a placement DAG: forward and
backward reachability over "block *j* starts at cell *s*". It returns the
earliest and latest realisable start of every block, the cells every line
configuration fills, and the cells no configuration fills. `difficulty/techniques.ts`
builds the recognisable tiers on top:

| Tier | Name | Deductions |
|---:|---|---|
| 1 | immediate | full and empty lines, exact fit (including after trimming known empty ends), count-complete lines |
| 2 | overlap | clue-only packed placements and their shared middle, empty cells beside a complete largest block |
| 3 | block | mark-aware earliest/latest start range per block, plus cells no locally feasible block can cover |
| 4 | consensus | complete single-line configuration consensus |
| 5 | contradiction | bounded multi-line assumption; **disabled** |

Tier 3 is deliberately weaker than tier 4. In line 8 with clues `[2,2]` and
`????1x??`, the only configurations are `00011011` and `11011000`. Cells 3 and 4
are filled in both, but a different block covers them in each configuration, so
the per-block ranges find no guaranteed filled cell. Tier 4's consensus does.
This is the regression test that separates the two techniques; it is not a
claim that every puzzle needs tier 4.

The wave solver applies every deduction the lowest productive tier finds on a
snapshot, deduplicates cells, then starts again at tier 1. A deduction counts
once even when several lines agree. The highest productive tier is the
operational required tier. A separate alternating-sweep diagnostic counts
orientation passes (one pass over all rows or all columns), starting with rows
or columns respectively.

## Score

Configuration lives in `difficulty/config.ts` with
`gradingAlgorithmVersion = 1`.

| Component | Normalisation | Weight |
|---|---|---:|
| technique complexity | `T = clamp((maxTechniqueTier - 1) / 3, 0, 1)` | 30 |
| dependency depth | `R = clamp((productiveWaves - 1) / 12, 0, 1)` | 25 |
| bottlenecks | `B = bottleneckWaves / eligibleProductiveWaves`, 0 when none | 20 |
| initial scarcity | `I = 1 - initialForcedCells / initialUnknownCells` | 15 |
| advanced frequency | `A = sqrt(advancedCells / initialUnknownCells)` | 5 |
| grid size | `S = clamp((area - 25) / 200, 0, 1)` | 5 |

`difficultyScore = clamp(30T + 25R + 20B + 15I + 5A + 5S, 0, 100)`.
`baseDifficulty = min(5, floor(difficultyScore / 20) + 1)`.
`difficultyLevel = clamp(max(baseDifficulty, maxTechniqueTier), 1, 5)` when the
technique floor is enabled. Scores are never rounded before classification.

A bottleneck wave is a tier 1-4 wave with `productiveLines / activeLines <= 0.10`
while at least 10% of the initially unknown cells are still unknown. Tier-5
waves are excluded. Initial solvability counts unique cells that tiers 1 and 2
deduce independently from the starting grid.

## Validation

A puzzle is rated only when the human-style solver fills the board and the
result matches every clue. Because every deduction is sound, that is a proof of
uniqueness. A puzzle that stalls is checked by a bounded exact verifier that
distinguishes `invalid`, `unique`, `ambiguous` and `unverified`; a stalled,
ambiguous or unverified puzzle never receives a difficulty level. An intended
solution, when supplied, must equal the solved board.

## Generator

`difficulty/generate.ts` samples monochrome pictures in a density range chosen
for the target, grades each candidate, and accepts only a solved, unique puzzle
whose measured level equals the request and whose quality checks pass. It never
relabels a near miss. After a third of the budget it mutates the closest solved
candidate. Budgets are deterministic evaluation counts:

| Target | Default evaluations | Density range |
|---|---:|---|
| Easy | 80 | 0.68-0.80 |
| Medium | 160 | 0.66-0.74 |
| Hard | 200 | 0.55-0.63 (10 × 10) / 0.60-0.68 (15 × 15) |
| Extreme | 160 | 0.55-0.64 |
| Genius | 200 | 0.46-0.54 |

Quality rejects a fill density outside 0.15-0.85, fewer than two waves for
difficulty 3 and above, and any non-unique or unsolved board. The repetitive
wave ratio is reported but is not a veto, because easy and hard puzzles can
legitimately use one technique for every wave.

The runtime package runs generation in its declared `nonogram-quick-play`
Blob worker (`packages/nonograms/runtime/worker/quick-play.ts`, called through
`generateWithWorker`); non-worker hosts use the same deterministic generator
directly. The server generates challenges directly. A generation failure is
reported explicitly; no lower-difficulty board is returned as the request.

## Compatibility

- The v1 generator, descriptor, level id and boards are frozen. Old Classic and
  Color seeds and saved attempts regenerate byte-identical boards and keep their
  legacy labels.
- `quickDescriptor` is a union: v2 is the tiered Classic
  `{seed, difficulty, version: 2}`; v1 is
  `{seed, size, difficulty, variation, version: 1}` for old Classic and Color.
  `generation.options.schema` accepts the legacy `size` and `variation`.
- Seed codes accept versions 1 and 2. A v1 code regenerates the frozen Classic
  or Color board; new Classic codes carry a tier. Play Seed is a platform-owned
  raw-code intake: the cartridge validates and prepares the code, and the
  platform shows only cartridge-supplied puzzle information. There is no board
  or option editor; v1 codes keep their frozen difficulty/size board and v2
  codes use the five Classic tiers.
- Leaderboards keep the five Classic tier boards and the nine Color
  size/difficulty boards. A startup background task re-grades old Classic
  results with the current rules and moves them from the retired
  `quick:<size>:<difficulty>` boards to `quick:<tier>`. Old v1 Classic levels
  completed after the update are re-graded for the same reason; Color keeps its
  own boards.
- Daily challenge settings expose one Classic Difficulty group (five values) and
  keep the hints and timer rules. Color is a beta Quick Play variation and is
  not offered as a daily challenge. Migration 036 clears active Nonogram
  challenge selections because their old grid-size choice was removed; an
  admin re-adds Nonograms with a difficulty. Prepared slots for the current
  occurrence stay playable until it closes.
- The shared rated seed pool is not enabled for Nonograms. Classic Quick Play
  generates locally on demand in the runtime worker, and server challenges use
  one tier-targeted call. In a 40-run iPhone-sized Chromium benchmark across
  1×–8× CPU throttling, every tier succeeded; at 8×, Genius stayed around
  0.9–1.1 s and the other tiers below 0.9 s. The tier-targeted shared pool
  remains available if real-device timing ever exceeds the 3–4 s budget.

## Limitations

- Tier 5 (bounded contradiction) is implemented but disabled; `Genius` is
  reachable through tier-4 single-line reasoning and the score.
- The board remains 5 × 5, 10 × 10 and 15 × 15; rectangular boards are supported
  by the grader but not offered by the game. Color Quick Play still selects its
  own size and uses the separate Color generator.
- Color puzzles are not measured by this engine. Color Quick Play and the
  Painted Aviary pack keep the newer Color gameboard and its own generator.
- Generated Classic Quick Play pictures are random monochrome patterns; there is
  no authored artwork to preserve.
- Duplicate clue grids are not detected across separate generation calls.
- Player telemetry is not used yet; the weights and thresholds are the initial
  research values and are ready for calibration.
- The sweep diagnostic counts orientation passes; Batenburg and Kosters' paper
  may define a sweep as a row/column pair. The field is documented as a pass
  count so future comparisons use the same unit.
- The calibration report is in
  [nonogram-difficulty-calibration.md](nonogram-difficulty-calibration.md).
