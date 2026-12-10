import { z } from 'zod'
import {
  GameRuleError, gameContractVersion, type GameDefinition, type GenerationRating, type GeneratedContent,
  type StoredLevel,
} from '../../game-sdk/src/game.js'
import type { PackDocument, PackRevision } from '../../game-sdk/src/packs.js'
import { upgradePackDocument } from '../../game-sdk/src/packs.js'
import { zip } from './metadata.js'
import {
  createZipAttempt, quickDescriptor, quickZip, validateZipAttempt, zipId, zipLevelFromContent,
  zipPackLevel, zipPacks, zipSaveSchema, type ZipEntry, type ZipLevel, type ZipSave,
} from './contracts.js'
import {
  generateZipPuzzle, parseZipContent, rateZipContent, zipGeneratorVersion, zipPathIssue, zipRulesVersion,
  zipSolve, zipTiers, type ZipContent, type ZipRating,
} from './rules.js'
import {
  parseZipBoard, zipBoardKey, zipLeaderboardRulesVersion, zipPuzzleKey, zipQuickBoards, zipResultAids,
  zipSeedCode,
} from './leaderboards.js'

const noRules = z.object({})
const emptyOptions = z.object({})

interface ZipGeneratedContent extends GeneratedContent {
  /** The generator's proof path. It is not persisted with the level. */
  solution?: number[]
  rating?: ZipRating
}

function emptyPacks() {
  return {
    schemas: {
      manifest: zipPacks.manifest as unknown as z.ZodType<PackDocument>,
      draft: zipPacks.draft as unknown as z.ZodType<PackDocument>,
      published: zipPacks.published as unknown as z.ZodType<PackDocument>,
    },
    builtIn: [] as const,
    async verify(input: unknown, _prior: readonly StoredLevel[] = []) {
      const draft = zipPacks.draft.parse(upgradePackDocument(input)) as PackDocument
      if (!draft.chapters.some(chapter => chapter.puzzles.length)) throw new GameRuleError('pack_empty')
      for (const chapter of draft.chapters) {
        for (const entry of chapter.puzzles as ZipEntry[]) {
          const content = parseZipContent(entry.content)
          if (!zipSolve(content, 1, 1_500_000).solutions.length)
            throw new GameRuleError('pack_puzzle_unverified', { title: entry.title })
        }
      }
      return zipPacks.published.parse({
        ...draft, chapters: draft.chapters.filter(chapter => chapter.puzzles.length),
      }) as PackDocument
    },
    materialize(pack: PackRevision) {
      const levels: ZipLevel[] = []
      for (const chapter of pack.data.chapters) {
        for (const entry of chapter.puzzles as ZipEntry[]) {
          levels.push({
            game: zipId,
            id: entry.levelId ?? ('pack:' + pack.id + ':' + levels.length + 1),
            revision: entry.levelRevision ?? pack.revision,
            ruleset: entry.ruleset,
            title: entry.title,
            source: pack.builtIn ? 'Built-in' : 'Creator',
            content: entry.content,
            pack: { id: pack.id, revision: pack.revision, stop: levels.length + 1, chapter: chapter.id },
          })
        }
      }
      return levels
    },
    sameContent(entry: ZipEntry, _rules: unknown, prior: ZipEntry) {
      return JSON.stringify(entry.content) === JSON.stringify(prior.content)
    },
  }
}

const tierGroup = {
  key: 'tier',
  label: 'Difficulty',
  kind: 'generation' as const,
  mode: 'single' as const,
  choices: zipTiers.map(tier => ({ id: tier, label: tier, value: tier })),
  defaultEnabled: [...zipTiers],
}

export const zipGame: GameDefinition<ZipLevel, ZipSave, Record<string, never>, Record<string, never>> = {
  contractVersion: gameContractVersion,
  id: zipId,
  meta: zip,
  preferences: z.object({ favoriteZip: z.boolean() }),
  play: {
    save: {
      schema: zipSaveSchema,
      create: (level, context) => createZipAttempt(level, context.playOptions),
      validate: (attempt, level) => validateZipAttempt(attempt, level),
    },
    rules: { schema: noRules, defaults: {} },
  },
  generation: {
    version: zipGeneratorVersion,
    quickPlay: quickDescriptor,
    options: {
      schema: emptyOptions,
      defaults: {},
      fields: [],
    },
    async generate(seed) {
      const puzzle = generateZipPuzzle(seed, zipGeneratorVersion)
      const generated: ZipGeneratedContent = {
        ruleset: zipRulesVersion,
        title: 'Zip',
        content: puzzle.content,
        generatorVersion: zipGeneratorVersion,
        solution: puzzle.solution,
        rating: puzzle.rating,
      }
      return generated
    },
    async materialize(seed, _options, content) {
      const tier = content.difficulty && zipTiers.includes(content.difficulty as never)
        ? content.difficulty as (typeof zipTiers)[number] : undefined
      return zipLevelFromContent(seed, parseZipContent(content.content), tier, zipGeneratorVersion)
    },
    describe(level) {
      if (level.source !== 'Generated' && level.source !== 'Challenge') return undefined
      if (level.generatorVersion && level.generatorVersion !== zipGeneratorVersion) return undefined
      const value = level as ZipLevel
      const parsed = quickDescriptor.safeParse({
        seed: level.seed,
        version: level.generatorVersion ?? zipGeneratorVersion,
      })
      return parsed.success ? { quickPlay: parsed.data } : undefined
    },
    async verify(content, _options) {
      const zipContent = parseZipContent(content.content as ZipContent)
      const proof = (content as ZipGeneratedContent).solution
      if (proof) {
        if (zipPathIssue(zipContent, proof, true)) throw new GameRuleError('zip_level_invalid')
        return
      }
      const solved = zipSolve(zipContent, 1, 1_500_000)
      if (!solved.solutions.length) throw new GameRuleError('zip_level_unsolved')
    },
    rate(content, _options): GenerationRating {
      const attached = (content as ZipGeneratedContent).rating
      if (attached) return attached
      const zipContent = parseZipContent(content.content as ZipContent)
      return rateZipContent(zipContent, (content as ZipGeneratedContent).solution)
    },
    ratingTiers: zipTiers,
  },
  packs: emptyPacks(),
  leaderboard: {
    quickBoards: zipQuickBoards,
    board: zipBoardKey,
    parseBoard: parseZipBoard,
    result: (level, attempt) => {
      const save = zipSaveSchema.parse(attempt)
      return {
        value: save.elapsedMs,
        unit: 'ms',
        lowerIsBetter: true,
        aids: zipResultAids(level, save.undos),
        rulesVersion: zipLeaderboardRulesVersion,
        puzzleContent: zipPuzzleKey(level),
        seedCode: zipSeedCode(level),
      }
    },
  },
  challenge: {
    options: {},
    rules: {},
    optionGroups: [tierGroup],
  },
}

export { zipPackLevel }
