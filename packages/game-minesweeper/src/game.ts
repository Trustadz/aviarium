import { z } from 'zod'
import {
  GameRuleError, gameContractVersion, type GameDefinition, type GenerationRating, type StoredLevel,
} from '../../game-sdk/src/game.js'
import type { PackDocument, PackRevision } from '../../game-sdk/src/packs.js'
import { minesweeper } from './metadata.js'
import {
  contentSchema, createMinesweeperAttempt, levelDifficulty, materializeMinesweeper,
  minesweeperId, minesweeperSaveSchema, normalizeMinesweeperSeed, quickDescriptor, quickPlayVersion,
  seedForTier, type MinesweeperContentSchema,
} from './contracts.js'
import {
  minesweeperBoardKey, minesweeperQuickBoards, minesweeperResult, parseMinesweeperBoard,
} from './leaderboards.js'
import {
  areaOf, clearedSafeCells, minesweeperRulesVersion, presetFor, replayMinesweeper, sameCells,
} from './rules.js'
import { generateRatedContent, keyForContent } from './difficulty.js'
import {
  minesweeperDifficulties, type MinesweeperDifficulty, type MinesweeperLevel, type MinesweeperSave,
} from './types.js'

const noRules = z.object({})

/** Quick Play only: the contract still requires pack schemas. */
function emptyPacks() {
  return {
    schemas: {
      manifest: z.never() as unknown as z.ZodType<PackDocument>,
      draft: z.never() as unknown as z.ZodType<PackDocument>,
      published: z.never() as unknown as z.ZodType<PackDocument>,
    },
    builtIn: [] as const,
    async verify(_input: unknown) {
      throw new GameRuleError('pack_empty')
    },
    materialize(_pack: PackRevision): MinesweeperLevel[] {
      return []
    },
  }
}

const difficultyGroup = {
  key: 'difficulty',
  label: 'Difficulty',
  kind: 'generation' as const,
  mode: 'single' as const,
  choices: minesweeperDifficulties.map(difficulty => ({
    id: difficulty,
    label: { easy: 'Easy', medium: 'Medium', hard: 'Hard', extreme: 'Extreme', genius: 'Genius' }[difficulty],
    value: difficulty,
  })),
  defaultEnabled: ['medium'],
}

function difficultyOf(level: MinesweeperLevel): MinesweeperDifficulty {
  return levelDifficulty(level)
}

function seedOf(level: MinesweeperLevel) {
  return level.seed ?? level.id
}

/**
 * Reject a save whose move log, snapshot, or finish state could not have been
 * produced by the real rules. A loss uses the platform's finished-but-unranked
 * `lives: 0` signal; a win completes the attempt.
 */
export function validateMinesweeperAttempt(input: unknown, level: StoredLevel) {
  const save = minesweeperSaveSchema.parse(input)
  const content = contentSchema.parse(level.content) as MinesweeperContentSchema
  const difficulty = difficultyOf(level as MinesweeperLevel)
  const preset = presetFor(difficulty)
  if (content.width !== preset.width || content.height !== preset.height ||
      content.mineCount !== preset.mineCount)
    throw new GameRuleError('minesweeper_level_invalid')
  if (save.width !== content.width || save.height !== content.height ||
      save.mineCount !== content.mineCount || save.difficulty !== difficulty)
    throw new GameRuleError('minesweeper_state_invalid')

  let state
  try {
    state = replayMinesweeper(content, seedOf(level as MinesweeperLevel),
      level.generatorVersion ?? quickPlayVersion, difficulty, save.moves)
  } catch (error) {
    if (error instanceof GameRuleError) throw new GameRuleError('minesweeper_state_invalid')
    throw error
  }

  const consistent = save.firstClick === state.firstClick &&
    sameCells(save.mines, state.mines) &&
    sameCells(save.revealed, state.revealed) &&
    sameCells(save.flags, state.flags) &&
    save.exploded === state.exploded &&
    save.won === state.won
  if (!consistent) throw new GameRuleError('minesweeper_state_invalid')

  if (state.won) {
    if (!save.completed || !save.won || save.exploded !== null || save.lives !== undefined)
      throw new GameRuleError('minesweeper_finished_invalid')
    const area = areaOf(content)
    if (clearedSafeCells(state) !== area - state.mines.size)
      throw new GameRuleError('minesweeper_finished_invalid')
  } else if (state.exploded !== null) {
    if (save.completed || save.won || save.lives !== 0)
      throw new GameRuleError('minesweeper_finished_invalid')
  } else if (save.completed || save.won || save.lives !== undefined) {
    throw new GameRuleError('minesweeper_finished_invalid')
  }
}

export const minesweeperGame: GameDefinition<MinesweeperLevel, MinesweeperSave,
  Record<string, never>, { difficulty: MinesweeperDifficulty }> = {
  contractVersion: gameContractVersion,
  id: minesweeperId,
  meta: minesweeper,
  scoring: { label: 'Time', format: 'time', lowerIsBetter: true },
  preferences: z.object({ favoriteMinesweeper: z.boolean() }),
  play: {
    save: {
      schema: minesweeperSaveSchema,
      create: (level, context) => createMinesweeperAttempt(level, context.playOptions),
      validate: (attempt, level) => validateMinesweeperAttempt(attempt, level),
    },
    rules: { schema: noRules, defaults: {} },
  },
  generation: {
    version: quickPlayVersion,
    quickPlay: quickDescriptor,
    describe(level) {
      if (level.source !== 'Generated' || !level.seed) return undefined
      const parsed = quickDescriptor.safeParse({
        seed: level.seed,
        version: level.generatorVersion ?? quickPlayVersion,
        difficulty: difficultyOf(level),
      })
      return parsed.success ? { quickPlay: parsed.data } : undefined
    },
    options: {
      schema: z.object({ difficulty: z.enum(minesweeperDifficulties) }),
      defaults: { difficulty: 'easy' },
      fields: [{
        key: 'difficulty',
        label: 'Difficulty',
        choices: minesweeperDifficulties.map(value => ({ value, label: difficultyGroup.choices
          .find(choice => choice.value === value)!.label })),
      }],
    },
    async generate(seed, options) {
      const normalized = normalizeMinesweeperSeed(seed, options.difficulty)
      const preset = presetFor(normalized.difficulty)
      return {
        ruleset: minesweeperRulesVersion,
        title: preset.label,
        difficulty: preset.label,
        generatorVersion: quickPlayVersion,
        content: generateRatedContent(normalized.seed, normalized.difficulty, quickPlayVersion),
      }
    },
    async verify(content) {
      const parsed = contentSchema.parse(content.content) as MinesweeperContentSchema
      const key = keyForContent(parsed)
      if (!key) throw new GameRuleError('minesweeper_level_invalid')
      const preset = presetFor(key)
      if (parsed.width !== preset.width || parsed.height !== preset.height ||
          parsed.mineCount !== preset.mineCount)
        throw new GameRuleError('minesweeper_level_invalid')
    },
    rate(content): GenerationRating {
      const parsed = contentSchema.parse(content.content) as MinesweeperContentSchema
      if (!parsed.difficultyBand) throw new GameRuleError('minesweeper_level_invalid')
      return {
        tier: parsed.difficultyBand,
        score: parsed.difficultyScore ?? 0,
        metrics: {
          width: parsed.width,
          height: parsed.height,
          cells: parsed.width * parsed.height,
          mineCount: parsed.mineCount,
          difficultyScore: parsed.difficultyScore,
          threeBv: parsed.threeBv,
          openings: parsed.openings,
          guesses: parsed.guesses,
          technique: parsed.technique,
        },
      }
    },
    ratingTiers: minesweeperDifficulties,
    ratingTierKey: 'difficulty',
    seedForTier: (tier, nonce) => seedForTier(tier as MinesweeperDifficulty, nonce),
    async materialize(seed, options, content) {
      return materializeMinesweeper(seed, options.difficulty, content.generatorVersion ?? quickPlayVersion,
        content.content)
    },
  },
  packs: emptyPacks(),
  leaderboard: {
    quickBoards: minesweeperQuickBoards,
    board: minesweeperBoardKey,
    parseBoard: parseMinesweeperBoard,
    result: (level, attempt) => minesweeperResult(level, attempt),
  },
  challenge: {
    options: { difficulty: 'medium' },
    rules: {},
    optionGroups: [difficultyGroup],
  },
}
