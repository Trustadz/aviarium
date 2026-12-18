import { z } from 'zod'
import {
  GameRuleError, gameContractVersion, type GameDefinition, type GeneratedContent, type StoredLevel,
} from '../../game-sdk/src/game.js'
import type { PackDocument, PackRevision } from '../../game-sdk/src/packs.js'
import { upgradePackDocument } from '../../game-sdk/src/packs.js'
import { sokoban } from './metadata.js'
import {
  createSokobanAttempt, quickDescriptor, quickSokoban, sokobanId, sokobanLevelFromContent,
  sokobanPackLevel, sokobanPacks, sokobanRulesVersion, sokobanSaveSchema, sokobanTiers,
  validateSokobanAttempt, type SokobanEntry, type SokobanLevel, type SokobanSave,
} from './contracts.js'
import {
  parseSokobanContent, sokobanBoard, sokobanIsSolved, sokobanReplay, sokobanTiers as tiers,
  type SokobanDirection, type SokobanTier,
} from './board.js'
import { generateSokobanPuzzle } from './generator.js'
import { sokobanGeneratorVersion } from './random.js'
import { solveSokoban } from './solver.js'
import type { SokobanRating } from './rating.js'
import {
  parseSokobanBoard, sokobanBoardKey, sokobanLeaderboardRulesVersion, sokobanPuzzleKey,
  sokobanQuickBoards, sokobanResultAids, sokobanSeedCode,
} from './leaderboards.js'

const noRules = z.object({})
const difficultyOption = z.object({ difficulty: z.enum(tiers) })

interface SokobanGeneratedContent extends GeneratedContent {
  /** The generator's verified forward history. Not persisted with the level. */
  solution?: SokobanDirection[]
  rating?: SokobanRating
}

function verifyContent(content: unknown, proof?: readonly SokobanDirection[]) {
  const parsed = parseSokobanContent(content)
  const board = sokobanBoard(parsed)
  if (sokobanIsSolved(board, { player: board.player, boxes: board.boxes }))
    throw new GameRuleError('sokoban_level_solved')
  if (proof) {
    let replay
    try { replay = sokobanReplay(board, proof) } catch { throw new GameRuleError('sokoban_level_unsolved') }
    if (!replay.solved) throw new GameRuleError('sokoban_level_unsolved')
    return
  }
  const solved = solveSokoban(board, { maxNodes: 250_000 })
  if (solved.status !== 'solved') throw new GameRuleError('sokoban_level_unsolved')
}

/** No authored levels in beta; the contract still requires pack schemas. */
function emptyPacks() {
  return {
    schemas: {
      manifest: sokobanPacks.manifest as unknown as z.ZodType<PackDocument>,
      draft: sokobanPacks.draft as unknown as z.ZodType<PackDocument>,
      published: sokobanPacks.published as unknown as z.ZodType<PackDocument>,
    },
    builtIn: [] as const,
    async verify(input: unknown, _prior: readonly StoredLevel[] = []) {
      const draft = sokobanPacks.draft.parse(upgradePackDocument(input)) as PackDocument
      if (!draft.chapters.some(chapter => chapter.puzzles.length)) throw new GameRuleError('pack_empty')
      for (const chapter of draft.chapters) {
        for (const raw of chapter.puzzles as SokobanEntry[]) {
          const content = parseSokobanContent(raw.content)
          const board = sokobanBoard(content)
          if (sokobanIsSolved(board, { player: board.player, boxes: board.boxes }))
            throw new GameRuleError('sokoban_level_solved', { title: raw.title })
          if (solveSokoban(board, { maxNodes: 250_000 }).status !== 'solved')
            throw new GameRuleError('sokoban_level_unsolved', { title: raw.title })
        }
      }
      return sokobanPacks.published.parse({
        ...draft, chapters: draft.chapters.filter(chapter => chapter.puzzles.length),
      }) as PackDocument
    },
    materialize(pack: PackRevision) {
      const levels: SokobanLevel[] = []
      for (const chapter of pack.data.chapters) {
        for (const entry of chapter.puzzles as SokobanEntry[]) {
          levels.push(sokobanPackLevel(entry, pack, levels.length + 1))
        }
      }
      return levels
    },
  }
}

const difficultyGroup = {
  key: 'difficulty',
  label: 'Difficulty',
  kind: 'generation' as const,
  mode: 'single' as const,
  choices: sokobanTiers.map(tier => ({ id: tier, label: tier, value: tier })),
  defaultEnabled: [...sokobanTiers],
}

export const sokobanGame: GameDefinition<SokobanLevel, SokobanSave, Record<string, never>,
  { difficulty: SokobanTier }> = {
  contractVersion: gameContractVersion,
  id: sokobanId,
  meta: sokoban,
  scoring: { label: 'Time', format: 'time', lowerIsBetter: true },
  preferences: z.object({ favoriteSokoban: z.boolean() }),
  play: {
    save: {
      schema: sokobanSaveSchema,
      create: (level, context) => createSokobanAttempt(level, context.playOptions),
      validate: (attempt, level) => validateSokobanAttempt(attempt, level),
    },
    rules: { schema: noRules, defaults: {} },
  },
  generation: {
    version: sokobanGeneratorVersion,
    quickPlay: quickDescriptor,
    options: {
      schema: difficultyOption,
      defaults: { difficulty: 'Easy' },
      fields: [{ key: 'difficulty', label: 'Difficulty',
        choices: sokobanTiers.map(tier => ({ value: tier, label: tier })) }],
    },
    async generate(seed, options) {
      const puzzle = generateSokobanPuzzle(seed, options.difficulty, sokobanGeneratorVersion)
      const generated: SokobanGeneratedContent = {
        ruleset: sokobanRulesVersion,
        title: options.difficulty,
        difficulty: options.difficulty,
        content: puzzle.content,
        generatorVersion: sokobanGeneratorVersion,
        solution: puzzle.solution,
        rating: puzzle.rating,
      }
      return generated
    },
    async materialize(seed, options, content) {
      return sokobanLevelFromContent(seed, parseSokobanContent(content.content), options.difficulty,
        sokobanGeneratorVersion)
    },
    describe(level) {
      if (level.source !== 'Generated' && level.source !== 'Challenge') return undefined
      const parsed = quickDescriptor.safeParse({
        seed: level.seed,
        version: level.generatorVersion ?? sokobanGeneratorVersion,
        difficulty: (level as SokobanLevel).difficulty ?? 'Easy',
      })
      return parsed.success ? { quickPlay: parsed.data } : undefined
    },
    async verify(content) {
      verifyContent(content.content, (content as SokobanGeneratedContent).solution)
    },
  },
  presentation: {
    level(level) {
      return {
        version: 1,
        facts: [
          { key: 'width', value: level.content.width, format: 'number' },
          { key: 'height', value: level.content.height, format: 'number' },
        ],
      }
    },
  },
  packs: emptyPacks(),
  leaderboard: {
    quickBoards: sokobanQuickBoards,
    board: sokobanBoardKey,
    parseBoard: parseSokobanBoard,
    result: (level, attempt) => {
      const save = sokobanSaveSchema.parse(attempt)
      return {
        value: save.elapsedMs,
        unit: 'ms',
        lowerIsBetter: true,
        aids: sokobanResultAids(level, save),
        rulesVersion: sokobanLeaderboardRulesVersion,
        puzzleContent: sokobanPuzzleKey(level),
        seedCode: sokobanSeedCode(level),
      }
    },
  },
  challenge: {
    options: { difficulty: 'Medium' },
    rules: {},
    optionGroups: [{ ...difficultyGroup, defaultEnabled: ['Medium'] }],
  },
}

export { quickSokoban }
