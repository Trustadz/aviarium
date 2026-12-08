import {
  adjacentMines, applyMinesweeperMove, areaOf, generateMines, initialMinesweeperState,
  minesweeperPresets, neighbors, presetFor, sortedCells, type MinesweeperState,
} from './rules.js'
import { minesweeperGeneratorVersion } from './random.js'
import type {
  MinesweeperContent, MinesweeperDifficulty, MinesweeperPreset,
} from './types.js'

/**
 * Per-board difficulty estimate.
 *
 * The community's standard workload measure is 3BV (the minimum number of left
 * clicks with flags free), which is why openings and isolated numbers matter.
 * No-guess statistics show how much the board structure changes the experience:
 * with a safe 3 × 3 first click, roughly 81% of Beginner boards, 54% of
 * Intermediate boards and 4.5% of Expert boards can be solved without a guess.
 * The score therefore combines:
 *
 * - mine density and board area (the classical difficulty dials);
 * - 3BV per cell and the size of the first opening (board structure);
 * - the number of forced guesses found by a deterministic logical solver;
 * - mine clustering, the user-visible proximity effect.
 *
 * The five states are the familiar Sudoku ladder. Each state has a preset board
 * and a score band; the generator tries several deterministic candidate
 * layouts and keeps the one closest to the selected band.
 */
export interface MinesweeperBoardRating {
  score: number
  band: MinesweeperDifficulty
  threeBv: number
  openings: number
  firstOpening: number
  guesses: number
  technique: 'single' | 'subset' | 'guess'
  usedSubset: boolean
  density: number
  mineCluster: number
}

export const difficultyBands: Record<MinesweeperDifficulty, readonly [number, number]> = {
  easy: [0, 35],
  medium: [35, 58],
  hard: [58, 73],
  extreme: [73, 87],
  genius: [87, 100],
}

export function difficultyBandForScore(score: number): MinesweeperDifficulty {
  if (score < 35) return 'easy'
  if (score < 58) return 'medium'
  if (score < 73) return 'hard'
  if (score < 87) return 'extreme'
  return 'genius'
}

const clamp = (value: number) => Math.max(0, Math.min(1, value))

export function centerCell(content: Pick<MinesweeperContent, 'width' | 'height'>) {
  return Math.floor(content.height / 2) * content.width + Math.floor(content.width / 2)
}

/** The board as it looks after a safe centre first click. */
export function openedBoard(content: MinesweeperContent, seed: string, version: number,
  difficulty: MinesweeperDifficulty) {
  return applyMinesweeperMove(content, seed, version, difficulty, initialMinesweeperState(),
    { kind: 'reveal', cell: centerCell(content) })
}

/** Minimum left clicks with flags free: openings + numbers no opening reaches. */
export function boardValue(content: MinesweeperContent, mines: ReadonlySet<number>) {
  const blank = (cell: number) => !mines.has(cell) && adjacentMines(mines, content, cell) === 0
  const visited = new Set<number>()
  let openings = 0
  for (let cell = 0; cell < areaOf(content); cell += 1) {
    if (mines.has(cell) || !blank(cell) || visited.has(cell)) continue
    openings += 1
    const stack = [cell]
    while (stack.length) {
      const current = stack.pop()!
      if (visited.has(current)) continue
      visited.add(current)
      for (const next of neighbors(content, current)) if (blank(next) && !visited.has(next)) stack.push(next)
    }
  }
  let isolatedNumbers = 0
  for (let cell = 0; cell < areaOf(content); cell += 1) {
    if (mines.has(cell) || blank(cell)) continue
    const touchesOpening = neighbors(content, cell).some(neighbour => blank(neighbour))
    if (!touchesOpening) isolatedNumbers += 1
  }
  return { threeBv: openings + isolatedNumbers, openings }
}

function hiddenAround(content: MinesweeperContent, state: MinesweeperState, cell: number) {
  return neighbors(content, cell).filter(neighbour =>
    !state.revealed.has(neighbour) && !state.flags.has(neighbour))
}

function flagsAround(state: MinesweeperState, content: MinesweeperContent, cell: number) {
  return neighbors(content, cell).filter(neighbour => state.flags.has(neighbour)).length
}

/**
 * A deterministic single-point + subset solver. It reports how many times the
 * board reaches a position where no local rule applies. The solver is allowed
 * to pick a known-safe cell at those points, so the count is a lower bound on
 * the guesses a player would need.
 */
export function logicalSolver(content: MinesweeperContent, start: MinesweeperState,
  seed: string, version: number, difficulty: MinesweeperDifficulty) {
  let state = start
  let guesses = 0
  let usedSubset = false
  const mines = start.mines
  const safeCells = areaOf(content) - mines.size
  const win = () => [...state.revealed].every(cell => !mines.has(cell)) &&
    cleared(state, mines) >= safeCells
  const cleared = (candidate: MinesweeperState, mineSet: ReadonlySet<number>) =>
    [...candidate.revealed].filter(cell => !mineSet.has(cell)).length
  const reveal = (cell: number) => {
    if (state.revealed.has(cell) || mines.has(cell)) return false
    if (state.flags.has(cell)) state = applyMinesweeperMove(content, seed, version, difficulty, state,
      { kind: 'flag', cell })
    state = applyMinesweeperMove(content, seed, version, difficulty, state, { kind: 'reveal', cell })
    return true
  }
  const flag = (cell: number) => {
    if (state.revealed.has(cell) || state.flags.has(cell)) return false
    state = applyMinesweeperMove(content, seed, version, difficulty, state, { kind: 'flag', cell })
    return true
  }

  for (let round = 0; round < areaOf(content) * 8 && !win(); round += 1) {
    let changed = false
    // Single-point rules.
    for (const cell of [...state.revealed]) {
      const number = adjacentMines(mines, content, cell)
      if (number === 0) continue
      const hidden = hiddenAround(content, state, cell)
      if (!hidden.length) continue
      const flags = flagsAround(state, content, cell)
      if (flags === number) {
        for (const target of hidden) { reveal(target); changed = true }
      } else if (flags + hidden.length === number) {
        for (const target of hidden) { flag(target); changed = true }
      }
      if (changed) break
    }
    if (changed) continue

    // Subset rule: compare the hidden neighbourhoods of nearby numbers.
    const revealedNumbers = [...state.revealed].filter(cell => adjacentMines(mines, content, cell) > 0)
    for (let first = 0; first < revealedNumbers.length && !changed; first += 1) {
      const a = revealedNumbers[first]!
      const hiddenA = hiddenAround(content, state, a)
      if (!hiddenA.length) continue
      const remainingA = adjacentMines(mines, content, a) - flagsAround(state, content, a)
      for (let second = first + 1; second < revealedNumbers.length; second += 1) {
        const b = revealedNumbers[second]!
        const hiddenB = hiddenAround(content, state, b)
        if (!hiddenB.length || hiddenA.length === hiddenB.length) continue
        const remainingB = adjacentMines(mines, content, b) - flagsAround(state, content, b)
        const firstLarger = hiddenA.length > hiddenB.length
        const larger = firstLarger ? hiddenA : hiddenB
        const smaller = firstLarger ? hiddenB : hiddenA
        if (!smaller.every(cell => larger.includes(cell))) continue
        const remainingLarger = firstLarger ? remainingA : remainingB
        const remainingSmaller = firstLarger ? remainingB : remainingA
        const extra = larger.filter(cell => !smaller.includes(cell))
        if (!extra.length) continue
        if (remainingLarger === remainingSmaller) {
          for (const cell of extra) reveal(cell)
          usedSubset = true
          changed = true
          break
        }
        if (remainingLarger - remainingSmaller === extra.length) {
          for (const cell of extra) flag(cell)
          usedSubset = true
          changed = true
          break
        }
      }
    }
    if (changed) continue

    // Global mine count is another exact deduction.
    const hiddenAll = Array.from({ length: areaOf(content) }, (_, cell) => cell)
      .filter(cell => !state.revealed.has(cell) && !state.flags.has(cell))
    if (hiddenAll.length) {
      if (state.flags.size === mines.size) {
        for (const cell of hiddenAll) reveal(cell)
        continue
      }
      if (state.flags.size + hiddenAll.length === mines.size) {
        for (const cell of hiddenAll) flag(cell)
        continue
      }
    }
    if (win()) break

    // Stuck: count one guess and take a known-safe cell. Prefer a frontier
    // cell with the most information to keep the count reproducible.
    guesses += 1
    const guess = hiddenAll.filter(cell => !mines.has(cell)).sort((left, right) => {
      const score = (cell: number) => neighbors(content, cell).filter(next => state.revealed.has(next)).length
      return score(right) - score(left) || left - right
    })[0]
    if (guess === undefined) break
    reveal(guess)
  }

  return {
    state,
    guesses,
    usedSubset,
    technique: guesses > 0 ? 'guess' as const : usedSubset ? 'subset' as const : 'single' as const,
  }
}

export function analyzeMinesweeperBoard(content: MinesweeperContent, seed: string,
  version = minesweeperGeneratorVersion, difficulty?: MinesweeperDifficulty): MinesweeperBoardRating {
  const key = difficulty ?? keyForContent(content)
  const opened = openedBoard(content, seed, version, key)
  const { threeBv, openings } = boardValue(content, opened.mines)
  const area = areaOf(content)
  const density = content.mineCount / area
  const firstOpening = opened.revealed.size
  const solved = logicalSolver(content, opened, seed, version, key)
  let mineCluster = 0
  for (const mine of opened.mines) {
    if (neighbors(content, mine).some(neighbour => opened.mines.has(neighbour))) mineCluster += 1
  }
  const cluster = content.mineCount ? mineCluster / content.mineCount : 0
  const raw = clamp(
    .30 * clamp((density - .10) / .16) +
    .22 * clamp((threeBv / area - .12) / .33) +
    .16 * clamp(Math.log(area / 81) / Math.log(600 / 81)) +
    .18 * clamp(solved.guesses / 4) +
    .06 * clamp((cluster - .2) / .6) +
    .03 * (solved.usedSubset ? 1 : 0) -
    .10 * clamp((firstOpening / area - .05) / .55),
  )
  const score = Math.round(1 + 99 * Math.pow(raw, .7))
  return {
    score,
    band: difficultyBandForScore(score),
    threeBv,
    openings,
    firstOpening,
    guesses: solved.guesses,
    technique: solved.technique,
    usedSubset: solved.usedSubset,
    density,
    mineCluster: cluster,
  }
}

/** The preset that matches a stored board, used when materializing old content. */
export function keyForContent(content: Pick<MinesweeperContent, 'width' | 'height' | 'mineCount'>): MinesweeperDifficulty {
  return (Object.values(minesweeperPresets) as readonly MinesweeperPreset[])
    .find(preset => preset.width === content.width && preset.height === content.height &&
      preset.mineCount === content.mineCount)?.key ?? 'medium'
}

function distanceToBand(score: number, difficulty: MinesweeperDifficulty) {
  const [low, high] = difficultyBands[difficulty]
  if (score < low) return low - score
  if (score >= high) return score - high + 1
  return 0
}

const candidateCount = 12

/**
 * Deterministically choose a mine layout for the requested state. Each
 * candidate uses the same seed with a distinct salt; the first candidate whose
 * calculated band matches wins. This keeps generation reproducible while the
 * selected state reflects the calculated board, and stops early so Quick Play
 * stays responsive.
 */
export function generateRatedContent(seed: string, difficulty: MinesweeperDifficulty,
  version = minesweeperGeneratorVersion): MinesweeperContent {
  const preset = presetFor(difficulty)
  let best: { content: MinesweeperContent; rating: MinesweeperBoardRating } | undefined
  for (let candidate = 0; candidate < candidateCount; candidate += 1) {
    const content: MinesweeperContent = {
      width: preset.width,
      height: preset.height,
      mineCount: preset.mineCount,
      mines: generateMines(seed, difficulty, version, candidate ? 'candidate:' + candidate : ''),
    }
    const rating = analyzeMinesweeperBoard(content, seed, version, difficulty)
    const distance = distanceToBand(rating.score, difficulty)
    if (!best || distance < distanceToBand(best.rating.score, difficulty)) best = { content, rating }
    if (distance === 0) break
  }
  const { content, rating } = best!
  return {
    ...content,
    difficultyScore: rating.score,
    difficultyBand: rating.band,
    threeBv: rating.threeBv,
    openings: rating.openings,
    guesses: rating.guesses,
    technique: rating.technique,
  }
}

/** Test-only solver: reveal every safe cell from the current state. */
export function autoSolveMinesweeper(content: MinesweeperContent, seed: string,
  version: number, difficulty: MinesweeperDifficulty, starting: MinesweeperState) {
  let state = starting
  const moves: number[] = []
  const encode = (kind: 'reveal' | 'flag', cell: number) => {
    const area = areaOf(content)
    return (kind === 'flag' ? area : 0) + cell
  }
  const act = (kind: 'reveal' | 'flag', cell: number) => {
    state = applyMinesweeperMove(content, seed, version, difficulty, state, { kind, cell })
    moves.push(encode(kind, cell))
  }
  if (state.firstClick === null) {
    const center = centerCell(content)
    if (state.flags.has(center)) act('flag', center)
    act('reveal', center)
  }
  for (let cell = 0; cell < areaOf(content); cell += 1) {
    if (state.won) break
    if (state.revealed.has(cell) || state.mines.has(cell)) continue
    if (state.flags.has(cell)) act('flag', cell)
    act('reveal', cell)
  }
  return { state, moves }
}
