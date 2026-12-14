import { z } from 'zod'
import { GameRuleError, gameContractVersion, type GameDefinition, type StoredLevel } from '../../game-sdk/src/game.js'
import { upgradePackDocument, type PackDocument } from '../../game-sdk/src/packs.js'
import { nonogramBuiltInPacks } from './built-in-packs.js'
import {
  createNonogramAttempt, gridSizeSchema, nonogramLevels, nonogramPacks, nonogramRulesSchema, nonogramsId, nonogramSaveSchema,
  puzzleContentSchema, quickDescriptor, quickNonogram, quickVariations, sameNonogramLevel, type NonogramEntry, type NonogramLevel, type NonogramPack,
  type NonogramRules, type NonogramSave,
} from './contracts.js'
import { nonograms } from './metadata.js'
import {
  isColorPuzzle, matchesPuzzle, randomDifficulties, randomSizes, solvePuzzle, type PuzzleContent, type RandomOptions,
} from './puzzles.js'
import {
  nonogramBoardKey, nonogramLeaderboardRulesVersion, nonogramPuzzleContent, nonogramQuickBoards, parseNonogramBoard,
} from './leaderboards.js'

const defaultRules: NonogramRules = { inOrder: false }
const settingGroup = (key: string, label: string, on: boolean) => ({
  key, label, kind: 'rule' as const,
  choices: [{ id: 'on', label: 'On', value: true }, { id: 'off', label: 'Off', value: false }],
  defaultEnabled: [on ? 'on' : 'off'],
})
const challengeSettingGroups = [
  settingGroup('nonogramHints', 'Enable hints', true),
  settingGroup('nonogramTimer', 'Show timer', true),
]
const sizeGroup = {
  key: 'size',
  label: 'Grid size',
  kind: 'generation' as const,
  choices: randomSizes.map(size => ({ id: String(size), label: String(size) + ' × ' + String(size), value: size })),
  defaultEnabled: ['10'],
}
const difficultyGroup = {
  key: 'difficulty',
  label: 'Difficulty',
  kind: 'generation' as const,
  choices: randomDifficulties.map(difficulty => ({ id: difficulty, label: difficulty, value: difficulty })),
  defaultEnabled: ['Easy', 'Medium', 'Hard'],
}

export function verifyNonogramPack(input: unknown, _prior: readonly StoredLevel[] = []): PackDocument {
  const draft = nonogramPacks.draft.parse(upgradePackDocument(input))
  if (!draft.chapters.some(chapter => chapter.puzzles.length)) throw new GameRuleError('pack_empty')
  for (const chapter of draft.chapters) {
    if (!chapter.puzzles.length) throw new GameRuleError('pack_chapter_empty', { chapter: chapter.title })
    for (const entry of chapter.puzzles) {
      const hasFill = isColorPuzzle(entry.content)
        ? entry.content.rows.some(runs => runs.length > 0)
        : entry.content.rows.some(runs => runs[0] > 0)
      if (!hasFill || !solvePuzzle(entry.content))
        throw new GameRuleError('pack_puzzle_unverified', { title: entry.title })
    }
  }
  return nonogramPacks.published.parse(draft) as PackDocument
}

export function validateNonogramAttempt(input: unknown, level: StoredLevel) {
  const save = nonogramSaveSchema.parse(input)
  const puzzle = puzzleContentSchema.parse(level.content)
  const length = puzzle.rows.length * puzzle.columns.length
  const wrongFormat = isColorPuzzle(puzzle) ? save.format !== 2 : save.format !== 1
  const outOfPalette = isColorPuzzle(puzzle) &&
    [save.board, ...save.undo].some(board => board.some(mark => mark > puzzle.colors.length + 1))
  if (wrongFormat || outOfPalette ||
      [save.board, ...save.undo].some(board => board.length !== length) ||
      save.completed !== matchesPuzzle(puzzle, save.board))
    throw new GameRuleError('saved_solution_invalid')
}

/** Nonograms' complete game definition; the platform owns packs, boards and challenges. */
export const nonogramsGame: GameDefinition<NonogramLevel, NonogramSave, NonogramRules, RandomOptions> = {
  contractVersion: gameContractVersion,
  id: nonograms.id,
  meta: nonograms,
  scoring: { label: 'Time', format: 'time', lowerIsBetter: true },
  preferences: z.object({ favoriteNonograms: z.boolean(), nonogramTimer: z.boolean(), nonogramHints: z.boolean() }),
  play: {
    save: {
      schema: nonogramSaveSchema,
      create: (level, context) => createNonogramAttempt(level, context.pack as NonogramPack | undefined, context.playOptions),
      validate: (attempt, level) => validateNonogramAttempt(attempt, level),
    },
    rules: { schema: nonogramRulesSchema, defaults: defaultRules },
  },
  generation: {
    version: 1,
    quickPlay: quickDescriptor,
    describe(level) {
      const variation = isColorPuzzle(level.content) ? 'color' : 'classic'
      const parsed = quickDescriptor.safeParse({ seed: level.seed, size: level.content.rows.length,
        difficulty: level.difficulty, variation, version: level.generatorVersion })
      return level.source === 'Generated' && parsed.success ? { quickPlay: parsed.data } : undefined
    },
    options: {
      schema: z.object({ size: gridSizeSchema, difficulty: z.enum(randomDifficulties), variation: z.enum(quickVariations).default('classic') }),
      defaults: { size: 10, difficulty: 'Medium', variation: 'classic' },
      // Variation is a Quick Play control, not a daily-challenge option. Keep
      // it out of the generation fields so the challenge selector stays Classic.
      fields: [
        { key: 'difficulty', label: 'Difficulty', choices: randomDifficulties.map(difficulty => ({ value: difficulty, label: difficulty })) },
        { key: 'size', label: 'Grid size', choices: randomSizes.map(size => ({ value: size, label: size + ' × ' + size })) },
      ],
    },
    generate: async (seed, options) => {
      const level = await quickNonogram({ ...options, variation: options.variation ?? 'classic', seed, version: 1 })
      if (!level) return undefined
      return { ruleset: 1, title: level.title, difficulty: level.difficulty, content: level.content,
        rules: {}, generatorVersion: level.generatorVersion ?? 1 }
    },
    materialize: async (seed, options, _content) => {
      const level = await quickNonogram({ ...options, variation: options.variation ?? 'classic', seed, version: 1 })
      if (!level) throw new GameRuleError('challenge_generation_failed')
      return level
    },
  },
  packs: {
    schemas: {
      manifest: nonogramPacks.manifest as unknown as z.ZodType<PackDocument>,
      draft: nonogramPacks.draft as unknown as z.ZodType<PackDocument>,
      published: nonogramPacks.published as unknown as z.ZodType<PackDocument>,
    },
    builtIn: nonogramBuiltInPacks,
    verify: async (pack, prior) => verifyNonogramPack(pack, prior),
    materialize: pack => nonogramLevels(pack as NonogramPack),
    sameContent: (entry, rules, prior, priorRules) => sameNonogramLevel(entry as NonogramEntry, rules, prior as NonogramEntry, priorRules),
  },
  leaderboard: {
    quickBoards: nonogramQuickBoards,
    board: nonogramBoardKey,
    parseBoard: parseNonogramBoard,
    result: (level, attempt) => {
      const save = nonogramSaveSchema.parse(attempt)
      return {
        value: save.elapsedMs, unit: 'ms', lowerIsBetter: true,
        rulesVersion: nonogramLeaderboardRulesVersion,
        puzzleContent: nonogramPuzzleContent(level.content as PuzzleContent),
      }
    },
  },
  challenge: {
    options: { size: 10, difficulty: 'Medium', variation: 'classic' },
    rules: defaultRules,
    optionGroups: [sizeGroup, difficultyGroup, ...challengeSettingGroups],
  },
}
