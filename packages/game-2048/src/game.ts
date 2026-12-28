import { z } from 'zod'
import {
  GameRuleError, gameContractVersion, type GameDefinition, type StoredLevel,
} from '../../game-sdk/src/game.js'
import {
  createTwenty48Attempt, quickDescriptor, quickPlayVersion, quickTwenty48, twenty48Id,
  twenty48RulesVersion, twenty48SaveSchema, validateTwenty48Attempt,
  type Twenty48Entry, type Twenty48Level, type Twenty48Save,
} from './contracts.js'
import { maxTile } from './rules.js'
import { twenty48 } from './metadata.js'
import {
  parseTwenty48Board, twenty48BoardKey, twenty48LeaderboardRulesVersion, twenty48PuzzleContent,
  twenty48QuickBoards, twenty48TimeBoardKey,
} from './leaderboards.js'

const noRules = z.object({})


export const twenty48Game: GameDefinition<Twenty48Level, Twenty48Save, Record<string, never>, Record<string, never>> = {
  contractVersion: gameContractVersion,
  id: twenty48Id,
  meta: twenty48,
  scoring: { label: 'Score', format: 'number', lowerIsBetter: false },
  play: {
    save: {
      schema: twenty48SaveSchema,
      create: (level, context) => createTwenty48Attempt(level, context.playOptions),
      validate: (attempt, level) => validateTwenty48Attempt(attempt, level),
    },
    rules: { schema: noRules, defaults: {} },
  },
  generation: {
    version: quickPlayVersion,
    quickPlay: quickDescriptor,
    describe(level) {
      if (level.source !== 'Generated' || !level.seed) return undefined
      const parsed = quickDescriptor.safeParse({ seed: level.seed, version: level.generatorVersion })
      return parsed.success ? { quickPlay: parsed.data } : undefined
    },
    options: {
      schema: z.object({}),
      defaults: {},
      fields: [],
    },
    async generate(seed) {
      const level = quickTwenty48(seed, quickPlayVersion)
      return {
        ruleset: twenty48RulesVersion,
        title: 'Classic',
        difficulty: 'Classic',
        content: level.content,
        generatorVersion: quickPlayVersion,
      }
    },
    async materialize(seed) {
      return quickTwenty48(seed, quickPlayVersion)
    },
    async verify(content) {
      const parsed = z.object({ start: z.array(z.number()).length(16), size: z.literal(4) }).safeParse(content.content)
      if (!parsed.success || parsed.data.start.filter(Boolean).length !== 2)
        throw new GameRuleError('twenty48_level_invalid')
    },
  },
  leaderboard: {
    // A score depends on the moves, so a replay of the same seed is a new run,
    // not a repeat of a solved puzzle. Every completed run posts immediately.
    cooldown: false,
    quickBoards: twenty48QuickBoards,
    board: twenty48BoardKey,
    parseBoard: parseTwenty48Board,
    result: (level, attempt) => {
      const save = twenty48SaveSchema.parse(attempt)
      return {
        value: save.score,
        unit: 'score',
        lowerIsBetter: false,
        aids: { moves: save.moves.length, reached2048: save.reached2048At !== undefined,
          maxTile: maxTile(save.board) },
        rulesVersion: twenty48LeaderboardRulesVersion,
        puzzleContent: twenty48PuzzleContent(level),
      }
    },
    extraResults: (level, attempt) => {
      const save = twenty48SaveSchema.parse(attempt)
      if (save.reached2048At === undefined) return []
      const board = twenty48TimeBoardKey(level)
      if (!board) return []
      return [{
        board,
        value: save.reached2048At,
        unit: 'ms',
        lowerIsBetter: true,
        rulesVersion: twenty48LeaderboardRulesVersion,
        puzzleContent: twenty48PuzzleContent(level),
      }]
    },
  },
  challenge: {
    options: {},
    rules: {},
    optionGroups: [],
  },
}
