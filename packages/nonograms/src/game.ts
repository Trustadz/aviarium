import { z } from 'zod'
import { GameRuleError, gameContractVersion, type GameDefinition, type GenerationRating, type StoredLevel } from '../../game-sdk/src/game.js'
import { upgradePackDocument, type PackDocument } from '../../game-sdk/src/packs.js'
import { nonogramBuiltInPacks } from './built-in-packs.js'
import {
  createNonogramAttempt, gridSizeSchema, legacyQuickDescriptor, nonogramLevels, nonogramPacks, nonogramRulesSchema,
  nonogramsId, nonogramSaveSchema, puzzleSchema, quickDescriptor, quickDescriptorV2, quickNonogram, sameNonogramLevel,
  type NonogramEntry, type NonogramLevel, type NonogramPack, type NonogramRules, type NonogramSave,
} from './contracts.js'
import { nonograms } from './metadata.js'
import { matchesClues, randomDifficulties, randomSizes, solveByDeduction, type Puzzle } from './puzzles.js'
import { difficultyLabels, type DifficultyLabel } from './difficulty/config.js'
import { gradePuzzle } from './difficulty/grade.js'
import {
  nonogramBoardKey, nonogramLeaderboardRulesVersion, nonogramPuzzleContent, nonogramQuickBoards, parseNonogramBoard,
} from './leaderboards.js'

const defaultRules: NonogramRules = { inOrder: false }
const settingGroup = (key: string, label: string, on: boolean) => ({
  key, label, kind: 'rule' as const,
  choices: [{ id: 'on', label: 'On', value: true }, { id: 'off', label: 'Off', value: false }],
  defaultEnabled: [on ? 'on' : 'off'],
})
const challengeSettingGroups = [settingGroup('nonogramTimer', 'Show timer', true)]
const difficultyGroup = {
  key: 'difficulty',
  label: 'Difficulty',
  kind: 'generation' as const,
  choices: difficultyLabels.map(difficulty => ({ id: difficulty, label: difficulty, value: difficulty })),
  defaultEnabled: [...difficultyLabels],
}

/** Generation options. `size` is accepted only for old v1 descriptors. */
export interface NonogramGenerationOptions {
  difficulty: DifficultyLabel
  size?: (typeof randomSizes)[number]
}

export function verifyNonogramPack(input: unknown, _prior: readonly StoredLevel[] = []): PackDocument {
  const draft = nonogramPacks.draft.parse(upgradePackDocument(input))
  if (!draft.chapters.some(chapter => chapter.puzzles.length)) throw new GameRuleError('pack_empty')
  for (const chapter of draft.chapters) {
    if (!chapter.puzzles.length) throw new GameRuleError('pack_chapter_empty', { chapter: chapter.title })
    for (const entry of chapter.puzzles)
      if (!entry.content.rows.some(runs => runs[0] > 0) || !solveByDeduction(entry.content))
        throw new GameRuleError('pack_puzzle_unverified', { title: entry.title })
  }
  return nonogramPacks.published.parse(draft) as PackDocument
}

export function validateNonogramAttempt(input: unknown, level: StoredLevel) {
  const save = nonogramSaveSchema.parse(input)
  const puzzle = puzzleSchema.parse(level.content)
  const length = puzzle.rows.length * puzzle.columns.length
  if ([save.board, ...save.undo].some(board => board.length !== length) ||
      save.completed !== matchesClues(puzzle, save.board))
    throw new GameRuleError('saved_solution_invalid')
}

/** Nonograms' complete game definition; the platform owns packs, boards and challenges. */
export const nonogramsGame: GameDefinition<NonogramLevel, NonogramSave, NonogramRules, NonogramGenerationOptions> = {
  contractVersion: gameContractVersion,
  id: nonograms.id,
  meta: nonograms,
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
    version: 2,
    quickPlay: quickDescriptor,
    describe(level) {
      if (level.source !== 'Generated') return undefined
      if (level.generatorVersion === 1) {
        const parsed = legacyQuickDescriptor.safeParse({
          seed: level.seed, size: level.content.rows.length, difficulty: level.difficulty, version: 1,
        })
        return parsed.success ? { quickPlay: parsed.data } : undefined
      }
      const parsed = quickDescriptorV2.safeParse({ seed: level.seed, difficulty: level.difficulty, version: 2 })
      return parsed.success ? { quickPlay: parsed.data } : undefined
    },
    options: {
      schema: z.object({ difficulty: z.enum(difficultyLabels), size: gridSizeSchema.optional() }),
      defaults: { difficulty: 'Medium' },
      fields: [
        { key: 'difficulty', label: 'Difficulty', choices: difficultyLabels.map(difficulty => ({ value: difficulty, label: difficulty })) },
      ],
    },
    generate: async (seed, options) => {
      const level = await generateFromOptions(seed, options)
      if (!level) return undefined
      return {
        ruleset: 1, title: level.title, difficulty: level.difficulty, content: level.content,
        generatorVersion: level.generatorVersion ?? 2,
      }
    },
    materialize: async (seed, options) => {
      const level = await generateFromOptions(seed, options)
      if (!level) throw new GameRuleError('challenge_generation_failed')
      return level
    },
    rate: (content, options) => rateGenerated(content.content as Puzzle | null, options),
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
        puzzleContent: nonogramPuzzleContent(level.content as Puzzle),
      }
    },
  },
  challenge: {
    options: { difficulty: 'Medium' },
    rules: defaultRules,
    optionGroups: [difficultyGroup, ...challengeSettingGroups],
  },
}

async function generateFromOptions(seed: string, options: NonogramGenerationOptions) {
  if (options.size) {
    // A v1 descriptor from an old client, seed code or saved attempt. Keep the
    // frozen board and its legacy label.
    const difficulty = randomDifficulties.find(value => value === options.difficulty)
    if (!difficulty) return undefined
    return quickNonogram({ seed, size: options.size, difficulty, version: 1 })
  }
  return quickNonogram({ seed, difficulty: options.difficulty, version: 2 })
}

function rateGenerated(content: Puzzle | null, options: NonogramGenerationOptions): GenerationRating {
  if (!content) throw new GameRuleError('puzzle_revision_unavailable')
  const report = gradePuzzle(content)
  if (options.size) {
    // Old boards keep their legacy label; the measured report stays available
    // in metrics for calibration.
    return {
      tier: options.difficulty,
      score: report.difficultyScore ?? 0,
      metrics: { ...report, legacyTier: options.difficulty },
    }
  }
  if (report.status !== 'rated' || !report.difficultyLabel)
    throw new GameRuleError('puzzle_revision_unavailable')
  return { tier: report.difficultyLabel, score: report.difficultyScore ?? 0, metrics: report }
}
