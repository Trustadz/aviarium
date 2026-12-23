import { z } from 'zod'
import { GameRuleError, gameContractVersion, type GameDefinition, type StoredLevel } from '../../game-sdk/src/game.js'
import { difficulties, type Difficulty } from '../../game-sdk/src/index.js'
import { builtInPacks } from './built-in-packs.js'
import { defaults, preferenceSchema, quickPlayOptionsSchema, quickPlayDescriptorSchema, saveSchema, quickPlayVersion, type PublishedLevel, type SudokuSave } from './contracts.js'
import { effectiveChapterRules, upgradePackDocument, type PackDocument } from '../../game-sdk/src/packs.js'
import { gradePuzzle } from './logic.js'
import { sudoku } from './metadata.js'
import {
  authoringPack, gradedPackSchema, packDraftSchema, packLevels, packManifestSchema, packRuleset, packRulesSchema,
  type GradedPack, type PackDraftData, type PackRules, type PublishedPack,
} from './packs.js'
import { rulesFor, sudokuSize } from './rules.js'
import { createSave } from './save.js'
import { quickPlayId, quickPlayLevel } from './seed-code.js'
import { validate } from './solver.js'
import { generateQuickPuzzle } from './quick-play.js'
import {
  parseSudokuBoard, sudokuBoardKey, sudokuLeaderboardRulesVersion, sudokuPuzzleContent, sudokuQuickBoards, sudokuSeedCode,
} from './leaderboards.js'

const defaultRules: PackRules = {
  inOrder: false, hints: true, autoNotes: true, lives: null, timeTrial: false, diagonal: false,
}
const settingGroup = (key: string, label: string, on: boolean) => ({
  key, label, kind: 'rule' as const,
  choices: [{ id: 'on', label: 'On', value: true }, { id: 'off', label: 'Off', value: false }],
  defaultEnabled: [on ? 'on' : 'off'],
})
const challengeSettingGroups = [
  settingGroup('hints', 'Enable hints', defaults.hints),
  settingGroup('autoNotes', 'Show Auto notes button', defaults.autoNotes),
  settingGroup('autoNoteDeletion', 'Automatically remove conflicting notes', defaults.autoNoteDeletion),
  settingGroup('mistakes', 'Highlight conflicts', defaults.mistakes),
  settingGroup('timer', 'Show timer', defaults.timer),
]
const sizeGroup = {
  key: 'size',
  label: 'Variation',
  kind: 'generation' as const,
  mode: 'single' as const,
  choices: [
    { id: '9', label: 'Classic Sudoku', value: 9 },
    { id: '6', label: 'Mini Sudoku', value: 6 },
  ],
  defaultEnabled: ['9'],
}
const difficultyGroup = {
  key: 'difficulty',
  label: 'Difficulty',
  kind: 'generation' as const,
  choices: difficulties.map(difficulty => ({
    id: difficulty,
    label: difficulty,
    value: difficulty,
    // Mini Sudoku only ships Easy and Medium puzzles.
    ...(difficulty === 'Easy' || difficulty === 'Medium' ? {} : { requires: { size: ['9'] } }),
  })),
  defaultEnabled: ['Easy', 'Medium', 'Hard'],
}

type SudokuEntry = PackDraftData['chapters'][number]['puzzles'][number]
type QuickPlayOptions = z.infer<typeof quickPlayOptionsSchema>

function difficultyRange(levels: readonly { difficulty?: string | null }[]) {
  const present = new Set(levels.map(level => level.difficulty)
    .filter((value): value is Difficulty => typeof value === 'string' && (difficulties as readonly string[]).includes(value)))
  const ordered = difficulties.filter(difficulty => present.has(difficulty))
  if (!ordered.length) return undefined
  return ordered.length === 1 ? ordered[0] : ordered[0] + '-' + ordered[ordered.length - 1]
}

export function verifySudokuPack(input: unknown, prior: readonly StoredLevel[] = []): GradedPack {
  const draft = authoringPack(packDraftSchema.parse(upgradePackDocument(input)))
  const known = new Map(prior.map(level => [level.id, level]))
  if (!draft.chapters.some(chapter => chapter.puzzles.length)) throw new GameRuleError('pack_empty')
  const chapters = draft.chapters.map(chapter => {
    if (!chapter.puzzles.length) throw new GameRuleError('pack_chapter_empty', { chapter: chapter.title })
    const puzzles = chapter.puzzles.map((puzzle, index) => {
      const effective = effectiveChapterRules(chapter, index + 1)
      const ruleset = packRuleset(effective, puzzle.grid)
      const diagonal = effective.diagonal ?? false
      if (ruleset === 3 && diagonal) throw new GameRuleError('pack_puzzle_unverified', { title: puzzle.title })
      const previous = puzzle.levelId && known.get(puzzle.levelId)
      if (previous && previous.grid === puzzle.grid && previous.ruleset === ruleset)
        return { ...puzzle, ruleset, difficulty: previous.difficulty ?? 'Medium' }
      const grid = Array.from(puzzle.grid, Number)
      if (validate(grid, 65_000, diagonal).kind !== 'unique')
        throw new GameRuleError('pack_puzzle_unverified', { title: puzzle.title })
      const { difficulty } = gradePuzzle(grid, diagonal)
      if (!difficulty) throw new GameRuleError('pack_puzzle_review', { title: puzzle.title })
      return { ...puzzle, ruleset, difficulty }
    })
    return { ...chapter, puzzles }
  })
  return gradedPackSchema.parse({ ...draft, chapters })
}

export function validateSudokuAttempt(input: unknown, level: StoredLevel, rules?: PackRules) {
  const save = saveSchema.parse(input)
  const limit = rules?.lives
  if (save.ruleset !== level.ruleset) throw new GameRuleError('saved_solution_invalid')
  const lives = save.lives
  if (limit ? lives === undefined || lives > limit || (lives === 0 && save.completed) : lives !== undefined)
    throw new GameRuleError('lives_rule_mismatch')
  const givens = Array.from(level.grid ?? '', Number)
  for (const board of [save.board, ...save.undo, ...save.redo]) {
    if (givens.some((given, cell) => given && board.entries[cell] !== given))
      throw new GameRuleError('fixed_digits_changed')
  }
  if (save.completed && !rulesFor(level.ruleset === 2, sudokuSize(givens.length)).verify(givens, save.board.entries))
    throw new GameRuleError('saved_solution_invalid')
}

/**
 * Sudoku's complete game definition. The platform owns packs, boards, saves and
 * challenges; Sudoku supplies its level/attempt codec, generator, result and
 * player/editor presentation.
 */
export const sudokuGame: GameDefinition<PublishedLevel, SudokuSave, PackRules, QuickPlayOptions> = {
  contractVersion: gameContractVersion,
  id: sudoku.id,
  meta: sudoku,
  scoring: { label: 'Time', format: 'time', lowerIsBetter: true },
  preferences: preferenceSchema,
  play: {
    save: {
      schema: saveSchema,
      // Migration 020 permanently removed the three original starter puzzles.
      isRetiredLevel: ({ level, levelRevision, ruleset }) =>
        levelRevision === 1 && ruleset === 1 && ['first-light', 'quiet-current', 'afterglow'].includes(level),
      create: (level, context) => createSave(level, context.pack as PublishedPack | undefined, context.playOptions),
      validate: (attempt, level, context) => validateSudokuAttempt(attempt, level, context.rules),
    },
    rules: { schema: packRulesSchema, defaults: defaultRules },
  },
  generation: {
    version: quickPlayVersion,
    quickPlay: quickPlayDescriptorSchema,
    describe(level) {
      const parsed = quickPlayDescriptorSchema.safeParse({ seed: level.seed, difficulty: level.difficulty,
        version: level.generatorVersion, size: level.ruleset === 3 ? 6 : undefined })
      return level.source === 'Generated' && parsed.success ? { quickPlay: parsed.data } : undefined
    },
    options: {
      schema: quickPlayOptionsSchema,
      defaults: { difficulty: 'Medium' },
      fields: [{ key: 'difficulty', label: 'Difficulty',
        choices: difficulties.map(difficulty => ({ value: difficulty, label: difficulty })) }],
    },
    generate: async (seed, options) => ({
      ruleset: options.size === 6 ? 3 : 1, title: options.size === 6 ? 'Mini Sudoku' : 'Classic',
      difficulty: options.difficulty,
      grid: generateQuickPuzzle(seed, options.difficulty, options.size), rules: {}, generatorVersion: quickPlayVersion,
    }),
    materialize: async (seed, options, content) => {
      const descriptor = { ...options, seed, version: quickPlayVersion as typeof quickPlayVersion }
      return quickPlayLevel(await quickPlayId(descriptor), content.grid ?? '', descriptor)
    },
  },
  packs: {
    schemas: {
      manifest: packManifestSchema as unknown as z.ZodType<PackDocument>,
      draft: packDraftSchema as unknown as z.ZodType<PackDocument>,
      published: gradedPackSchema as unknown as z.ZodType<PackDocument>,
    },
    builtIn: builtInPacks,
    verify: async (pack, prior) => verifySudokuPack(pack, prior),
    materialize: pack => packLevels(pack as PublishedPack),
  },
  leaderboard: {
    quickBoards: sudokuQuickBoards,
    board: sudokuBoardKey,
    parseBoard: parseSudokuBoard,
    result: (level, attempt) => {
      const save = saveSchema.parse(attempt)
      return {
        value: save.elapsedMs, unit: 'ms', lowerIsBetter: true,
        aids: save.hintsUsed === undefined ? save.aids : { ...save.aids, hintsUsed: save.hintsUsed },
        rulesVersion: sudokuLeaderboardRulesVersion, puzzleContent: sudokuPuzzleContent(level),
        seedCode: sudokuSeedCode(level),
      }
    },
  },
  presentation: {
    level(level) {
      // Quick Play and challenge levels already show their title and difficulty
      // through the shared player/save surfaces. Authored pack stops add the
      // declared difficulty and Mini variation to pack navigation and History.
      if (!level.pack) return undefined
      const facts = level.difficulty
        ? [{ key: 'difficulty', value: level.difficulty, format: 'text' as const }]
        : []
      return facts.length ? { version: 1, facts } : undefined
    },
    pack(pack) {
      const puzzles = (pack as PublishedPack).data.chapters.flatMap(chapter => chapter.puzzles)
      const difficulty = difficultyRange(puzzles)
      return difficulty
        ? { version: 1, facts: [{ key: 'difficulty', value: difficulty, format: 'text' as const }] }
        : undefined
    },
  },
  challenge: {
    options: { size: 9, difficulty: 'Medium' },
    rules: defaultRules,
    optionGroups: [sizeGroup, difficultyGroup, ...challengeSettingGroups],
  },
}
