import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { formatSeedCode, parseSeedCode } from '../../game-sdk/src/seed-code.js'
import type { PresentationFacts } from '../../game-sdk/src/presentation.js'
import {
  createMinesweeperAttempt, difficultySchema, levelDifficulty, materializeMinesweeper, minesweeperId,
  minesweeperSaveSchema, quickMinesweeper, quickPlayVersion, seedForTier, seedSchema,
} from '../src/contracts.js'
import type { MinesweeperDifficulty, MinesweeperLevel, MinesweeperSave } from '../src/types.js'

export function translator(init: RuntimeInit) {
  return (message: string, values?: Record<string, string | number>) => {
    const template = init.platformLabels[message] ?? init.locales[init.locale]?.[message] ??
      init.locales[init.defaultLocale]?.[message] ?? message
    return formatTemplate(template, values)
  }
}

/** Substitute the simple placeholders used by game-owned copy. */
export function formatTemplate(template: string, values: Record<string, string | number> | undefined) {
  return template.replace(/\{(\w+)\}/g, (match, key: string) =>
    values && values[key] !== undefined ? String(values[key]) : match)
}

function invalidSeedOptions(): never {
  throw new Error('seed_invalid_options')
}

function invalidSeed(): never {
  throw new Error('seed_malformed')
}

/** Prepare one level from a shared seed code or a raw platform-supplied seed. */
export function prepareSeedLevel(init: RuntimeInit): MinesweeperLevel {
  const input = init.seedInput ?? {}
  let seed: string | undefined
  let version = input.version ?? quickPlayVersion
  let rawBoard: Record<string, unknown> | undefined = input.board

  if (input.code !== undefined && input.code !== '') {
    const parsed = parseSeedCode(input.code, 'minesweeper')
    if (!parsed.ok) throw new Error('seed_' + parsed.error)
    version = parsed.value.version
    seed = parsed.value.seed
    rawBoard = input.board ?? parsed.value.board
  } else if (input.seed) {
    seed = input.seed
  } else {
    seed = crypto.randomUUID()
  }

  if (version !== quickPlayVersion) throw new Error('seed_unsupported-version')
  if (rawBoard && Object.keys(rawBoard).some(key => key !== 'difficulty')) return invalidSeedOptions()
  const rawDifficulty = rawBoard?.difficulty
  if (rawDifficulty !== undefined && typeof rawDifficulty !== 'string') return invalidSeedOptions()
  const difficulty = difficultySchema.safeParse(rawDifficulty ?? 'easy')
  if (!difficulty.success) return invalidSeedOptions()
  if (seed === undefined || !seedSchema.safeParse(seed).success) return invalidSeed()

  if (input.code !== undefined || input.seed !== undefined) {
    const level = quickMinesweeper(seed, difficulty.data, version)
    return materializeMinesweeper(level.seed ?? seed, difficulty.data, version, level.content)
  }

  return freshQuickPlayLevel(difficulty.data, version)
}

/** Match the legacy local Quick Play fallback: try a few fresh seeds and keep
 * the closest rated board when no candidate reaches the requested band. */
function freshQuickPlayLevel(difficulty: MinesweeperDifficulty, version: number): MinesweeperLevel {
  let fallback: MinesweeperLevel | undefined
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const candidate = seedForTier(difficulty, crypto.randomUUID())
    const level = quickMinesweeper(candidate, difficulty, version)
    if (level.content.difficultyBand === difficulty) {
      return materializeMinesweeper(level.seed ?? candidate, difficulty, version, level.content)
    }
    fallback = level
  }
  const chosen = fallback!
  return materializeMinesweeper(chosen.seed ?? chosen.id, difficulty, version, chosen.content)
}

export function prepareLevel(init: RuntimeInit): MinesweeperLevel {
  if (init.level !== undefined && init.level !== null) return init.level as MinesweeperLevel
  if (init.mode === 'seed-review') return prepareSeedLevel(init)
  throw new Error('level_missing')
}

export function prepareInitialSave(init: RuntimeInit, level: MinesweeperLevel): MinesweeperSave {
  if (init.initialState === undefined) return createMinesweeperAttempt(level, init.playOptions)
  const parsed = minesweeperSaveSchema.parse(init.initialState)
  if (parsed.game !== minesweeperId || parsed.level !== level.id ||
      parsed.levelRevision !== level.revision || parsed.ruleset !== level.ruleset)
    throw new Error('save_level_mismatch')
  const ended = parsed.completed || parsed.lives === 0
  return { ...parsed, ended, resumable: !ended }
}

export function newGameLevel(_init: RuntimeInit, level: MinesweeperLevel): MinesweeperLevel {
  return freshQuickPlayLevel(levelDifficulty(level), quickPlayVersion)
}

/** The platform seed code for a generated board, matching the legacy share payload. */
export function shareCode(_init: RuntimeInit, level: MinesweeperLevel) {
  if (level.source !== 'Generated' || !level.seed) return undefined
  try {
    return formatSeedCode({
      game: minesweeperId,
      version: level.generatorVersion ?? quickPlayVersion,
      seed: level.seed,
      board: { difficulty: levelDifficulty(level) },
      options: {},
    })
  } catch {
    return undefined
  }
}

/** Completion facts rendered by the shared leaderboard annotations, separate from the save. */
export function presentationFacts(save: MinesweeperSave): PresentationFacts {
  return {
    version: 1,
    facts: [{ key: 'flags', value: save.flags.length, format: 'number' }],
  }
}

export type RuntimeTranslate = (message: string, values?: Record<string, string | number>) => string
