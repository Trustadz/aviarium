/**
 * Deterministic Sokoban difficulty evidence.
 *
 * Run with: node --import tsx scripts/sokoban-evidence.ts
 * It prints representative boards per tier, the generator's verified solution
 * statistics, and an exhaustive A* optimal push count for comparison. This is
 * an offline calibration tool; the game itself never needs the exhaustive run.
 */
import { parseSokobanContent, sokobanBoard, sokobanReplay, sokobanTiers } from '../packages/game-sokoban/src/index.js'
import { generateSokobanPuzzle } from '../packages/game-sokoban/src/generator.js'
import { solveSokoban } from '../packages/game-sokoban/src/solver.js'

const seedPrefix = process.argv[2] ?? 'sokoban-evidence'

for (const tier of sokobanTiers) {
  console.log('\n## ' + tier)
  const rows = []
  for (let index = 0; index < 5; index += 1) {
    const seed = seedPrefix + '-' + index
    const puzzle = generateSokobanPuzzle(seed, tier)
    const board = sokobanBoard(parseSokobanContent(puzzle.content))
    const replay = sokobanReplay(board, puzzle.solution)
    rows.push({
      seed,
      size: puzzle.content.width + 'x' + puzzle.content.height,
      boxes: board.boxes.length,
      verifiedPushes: replay.pushes,
      verifiedMoves: replay.moves,
      complexity: puzzle.rating.complexity,
      assignmentLowerBound: puzzle.rating.metrics.assignmentLowerBound,
      corridor: puzzle.rating.metrics.corridorRatio,
      interaction: puzzle.rating.metrics.interactionPushes,
      counterintuitive: puzzle.rating.metrics.counterintuitivePushes,
    })
  }
  console.table(rows)
  const representative = generateSokobanPuzzle(seedPrefix + '-0', tier)
  const board = sokobanBoard(parseSokobanContent(representative.content))
  const optimal = solveSokoban(board, { maxNodes: 600_000, maxMs: 10_000 })
  console.log('Representative board (' + representative.content.width + 'x' + representative.content.height + '):')
  console.log(representative.content.rows.join('\n'))
  console.log('Verified solution (upper bound) pushes:', representative.rating.metrics.pushes,
    'moves:', representative.rating.metrics.moves,
    'optimal A*:', optimal.status, 'pushes:', optimal.pushes, 'moves:', optimal.moves,
    'nodes:', optimal.nodes)
}
