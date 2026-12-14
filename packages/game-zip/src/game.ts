import { z } from 'zod'
import {
  GameRuleError, gameContractVersion, type GameDefinition, type GenerationRating, type GeneratedContent,
  type StoredLevel,
} from '../../game-sdk/src/game.js'
import type { PackDocument, PackRevision } from '../../game-sdk/src/packs.js'
import { upgradePackDocument } from '../../game-sdk/src/packs.js'
import { zip } from './metadata.js'
import {
  createZipAttempt, quickDescriptor, quickZip, validateZipAttempt, zipDefaultRules, zipId, zipLevelFromContent,
  zipPackLevel, zipPacks, zipRulesSchema, zipSaveSchema, type ZipEntry, type ZipLevel, type ZipRules, type ZipSave,
} from './contracts.js'
import {
  parseZipContent, zipGeneratorVersion, zipPathIssue, zipRulesVersion, zipTiers, type ZipContent,
} from './rules.js'
import { generateZipPuzzle, zipCuratedSeeds, zipSeedForTier } from './generation.js'
import { assessZipContent } from './difficulty.js'
import { zipCountSolutions } from './graph.js'
import {
  parseZipBoard, zipBoardKey, zipLeaderboardRulesVersion, zipPuzzleKey, zipQuickBoards, zipResultAids,
  zipSeedCode,
} from './leaderboards.js'

const emptyOptions = z.object({})

interface ZipGeneratedContent extends GeneratedContent {
  /** The generator's proof path. It is not persisted with the level. */
  solution?: number[]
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
          const solved = zipCountSolutions(content, 2, 1_500_000, Date.now() + 30_000)
          if (solved.solutions.length !== 1 || !solved.complete)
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
  choices: zipTiers.map(tier => ({ id: tier, label: tier, value: tier })),
  defaultEnabled: [...zipTiers],
}

const settingGroup = (key: string, label: string, on: boolean) => ({
  key, label, kind: 'rule' as const,
  choices: [{ id: 'on', label: 'On', value: true }, { id: 'off', label: 'Off', value: false }],
  defaultEnabled: [on ? 'on' : 'off'],
})
const challengeSettingGroups = [
  settingGroup('zipHints', 'Enable hints', true),
  settingGroup('zipTimer', 'Show timer', true),
]

export const zipGame: GameDefinition<ZipLevel, ZipSave, ZipRules, Record<string, never>> = {
  contractVersion: gameContractVersion,
  id: zipId,
  meta: zip,
  scoring: { label: 'Time', format: 'time', lowerIsBetter: true },
  preferences: z.object({ favoriteZip: z.boolean(), zipHints: z.boolean(), zipTimer: z.boolean() }),
  play: {
    save: {
      schema: zipSaveSchema,
      create: (level, context) => createZipAttempt(level, context.playOptions),
      validate: (attempt, level) => validateZipAttempt(attempt, level),
    },
    rules: { schema: zipRulesSchema, defaults: zipDefaultRules },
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
      return {
        ruleset: zipRulesVersion,
        title: 'Zip',
        content: puzzle.content,
        generatorVersion: zipGeneratorVersion,
        solution: puzzle.solution,
      }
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
      if (proof && zipPathIssue(zipContent, proof, true)) throw new GameRuleError('zip_level_invalid')
      const solved = zipCountSolutions(zipContent, 2, 1_500_000, Date.now() + 10_000)
      if (solved.solutions.length >= 2) throw new GameRuleError('zip_level_non_unique')
      if (solved.solutions.length === 0) {
        throw new GameRuleError(solved.complete ? 'zip_level_unsolved' : 'zip_level_unverified')
      }
      if (!solved.complete) throw new GameRuleError('zip_level_unverified')
    },
    rate(content, _options): GenerationRating {
      const zipContent = parseZipContent(content.content as ZipContent)
      const assessment = assessZipContent(zipContent)
      // Per-move diagnostics are useful in development but too large for every
      // seed-pool row; the summary keeps the seed pool columns and the metric
      // breakdown.
      const { moves: _moves, ...metrics } = assessment.metrics
      return {
        tier: assessment.tier,
        score: assessment.score ?? 0,
        metrics,
        confirmed: assessment.confirmed,
      }
    },
    ratingTiers: zipTiers,
    seedForTier: (tier, nonce) => zipSeedForTier(tier, nonce, zipGeneratorVersion),
    poolTarget: 250,
    storeContent: true,
    challengeSeedForTier: (tier, nonce) =>
      (zipCuratedSeeds as Readonly<Record<string, readonly string[]>>)[tier]?.[0] ?? nonce,
    bootstrapSeeds: Object.entries(zipCuratedSeeds).flatMap(([tier, seeds]) =>
      seeds.map(seed => ({ tier, seed }))),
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
        aids: zipResultAids(save.hints),
        rulesVersion: zipLeaderboardRulesVersion,
        puzzleContent: zipPuzzleKey(level),
        seedCode: zipSeedCode(level),
      }
    },
  },
  challenge: {
    options: {},
    rules: zipDefaultRules,
    optionGroups: [tierGroup, ...challengeSettingGroups],
  },
}

export { zipPackLevel }
