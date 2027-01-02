/**
 * The game contract.
 *
 * A game owns gameplay and level creation. The platform owns routing, packs,
 * leaderboards, saves/resume, offline assets and daily-challenge scheduling.
 * The shared definition is imported by both the browser and the server; it must
 * stay free of React, Fastify and pg imports.
 *
 * The important ownership split is:
 * - the game returns a GameResult (how the attempt was scored);
 * - the platform assigns the board (general level/quick board or challenge slot);
 * - the game submits data for the platform-owned result sheet.
 * - the platform renders, animates and navigates the end screen.
 * That makes a challenge result leaking onto a general board structurally
 * impossible instead of a review rule.
 */
import type { z } from 'zod'
import type { GameLevel, GameMetadata } from './index.js'
import type { GameAttempt, PlayOptions } from './progress.js'
import type { LeaderboardBoardKey, LeaderboardValueUnit } from './leaderboards.js'
import type { BuiltInPack, PackDocument, PackRevision } from './packs.js'
import type { PresentationFacts } from './presentation.js'

export const gameContractVersion = 1

/** JSON-safe effective gameplay rules for one level. */
export type GameRuleValues = Readonly<Record<string, unknown>>

/** The game-owned payload of one generated or authored level. */
export interface GeneratedContent {
  ruleset: number
  title: string
  difficulty?: string | null
  /** Legacy Sudoku storage only. New games use `content`. */
  grid?: string | null
  /** Opaque game-owned JSON, persisted in published_levels.content. */
  content?: unknown
  generatorVersion: number
}

/** One selectable value rendered by the platform's Quick Play/admin forms. */
export interface GameOptionField {
  key: string
  /**
   * Message key. Game-specific keys must exist in the game's locale resources;
   * platform-owned standard keys resolve from the platform dictionary.
   */
  label: string
  choices: readonly { value: string | number; label: string }[]
}

/** Reserved extension point for future challenge option variants. */
export interface GameOptionGroup {
  key: string
  /** Localization key; game-specific keys live in the game dictionary. */
  label: string
  kind: 'generation' | 'rule'
  /** `single` renders one choice, such as a variation dropdown. Defaults to multiple. */
  mode?: 'single' | 'multiple'
  choices: readonly {
    id: string
    label: string
    value: string | number | boolean | null
    /** Group choice ids that must be selected for this value to be usable. */
    requires?: Readonly<Record<string, readonly string[]>>
  }[]
  defaultEnabled: readonly string[]
}

export interface GameGeneration<Options, Level extends GameLevel> {
  version: number
  options: {
    /** User-selectable values only. The seed is passed separately. */
    schema: z.ZodType<Options>
    defaults: Options
    fields: readonly GameOptionField[]
  }
  /** Pure and deterministic: same (seed, options) => same content. */
  generate(seed: string, options: Options): Promise<GeneratedContent | undefined>
  /** Optional descriptor schema for legacy Quick Play payloads. */
  quickPlay?: z.ZodType<unknown>
  /** Optional platform hook: derive legacy mutation extras from a level. */
  describe?(level: Level): Record<string, unknown> | undefined
  /**
   * Optional for legacy id compatibility. Without it the platform builds a
   * default generated level from the content and a stable id.
   */
  materialize?(seed: string, options: Options, content: GeneratedContent): Level | Promise<Level>
  /** Optional pre-persist check (unique solution, grade, solvability). */
  verify?(content: GeneratedContent, options: Options): Promise<void>
  /**
   * Optional difficulty rating. Games that rate a board by how hard it is to
   * solve can opt into the platform seed pool, pre-generation and rated
   * challenges. The tier is the stable public difficulty label.
   */
  rate?(content: GeneratedContent, options: Options): Promise<GenerationRating> | GenerationRating
  /** The ordered tiers `rate` can return, easiest first. */
  ratingTiers?: readonly string[]
  /**
   * The option-group key whose value names the requested rating tier. Defaults
   * to `tier`; games whose difficulty option has another key can declare it.
   */
  ratingTierKey?: string
  /**
   * Build a seed that already carries the requested tier for seed-pool
   * generation. Games whose board depends on the difficulty option use this
   * so the pool's one seed column can rate every tier. The nonce is unique.
   */
  seedForTier?: (tier: string, nonce: string) => string
  /**
   * Build a seed that already grades into the requested tier for a cold
   * challenge pool. This runs once while preparing a challenge, so it must be
   * cheap; unlike `seedForTier`, it is not used to fill the pool.
   */
  challengeSeedForTier?: (tier: string, nonce: string) => string
  /**
   * Approved seeds to insert into the seed pool on its first run. They keep a
   * cold pool varied instead of pinning Quick Play to one generated board.
   * The pool rates each seed and checks the declared tier before storing it.
   */
  bootstrapSeeds?: readonly { tier: string; seed: string }[]
  /**
   * Minimum unplayed approved seeds to keep for each of this game's rating
   * tiers. The platform default is 250 per difficulty.
   */
  poolTarget?: number
  /**
   * Whether approved boards are stored alongside their seeds. Storing content
   * makes starts and offline play instant; turning it off saves space but asks
   * the client to rebuild the board from the seed. Defaults to true.
   */
  storeContent?: boolean
}

/** A game-owned difficulty rating for one generated board. */
export interface GenerationRating {
  tier: string
  /** Game-owned numeric score; lower is easier. */
  score: number
  metrics?: unknown
  /**
   * False when the game could not complete the grade within its own budget.
   * The seed pool and challenge loops skip unconfirmed ratings instead of
   * treating a provisional tier as an approved board.
   */
  confirmed?: boolean
}

export interface SaveContext<Rules extends GameRuleValues> {
  /** Present for an authored pack level; absent for Quick Play / challenge levels. */
  pack?: PackRevision
  /** Player-selected presentation options captured when the attempt starts. */
  playOptions?: PlayOptions
  rules: Rules
}

export interface GamePlay<Level extends GameLevel, Attempt extends GameAttempt, Rules extends GameRuleValues> {
  save: {
    schema: z.ZodType<Attempt>
    /** Identify a permanently retired puzzle after the server cannot find its revision. */
    isRetiredLevel?(attempt: Pick<GameAttempt, 'level' | 'levelRevision' | 'ruleset'>): boolean
    create(level: Level, context: SaveContext<Rules>): Attempt
    /** Throws GameRuleError; the platform maps it to the API envelope. */
    validate(attempt: Attempt, level: Level, context: SaveContext<Rules>): void
  }
  rules: {
    schema: z.ZodType<Rules>
    defaults: Rules
  }
}

export interface GamePacks<Level extends GameLevel, Rules extends GameRuleValues> {
  schemas: {
    manifest: z.ZodType<PackDocument>
    draft: z.ZodType<PackDocument>
    published: z.ZodType<PackDocument>
  }
  builtIn: readonly BuiltInPack[]
  verify(pack: PackDocument, prior: readonly StoredLevel[]): Promise<PackDocument>
  /** Pack document -> exact level rows. The platform owns ordering/revisions. */
  materialize(pack: PackRevision): Level[]
}

/** How Aviarium formats a result-sheet measurement. Times are, as elsewhere, milliseconds. */
export type GameResultFormat = 'time' | 'number'

/** The game's primary measurement, declared once for the result sheet. */
export interface GameScoring {
  /** Localization key for the measure's name, such as "Time" or "Score"; a custom key is game-owned. */
  label: string
  format: GameResultFormat
  /** The direction of "better" for the primary measure. */
  lowerIsBetter: boolean
}

/** One optional secondary measurement on a result sheet. */
export interface GameResultMetric {
  /** Localized metric name supplied by the game. */
  label: string
  value: number
  /** Defaults to number. */
  format?: GameResultFormat
}

/**
 * The data-only result a game submits when a run has ended. Aviarium owns the
 * result sheet, its animation, its leaderboard comparison and its actions.
 * A game supplies at most four metrics; Aviarium ignores anything beyond four.
 */
export interface GameResultSubmission {
  /** Optional game-authored title. Aviarium uses "Run complete" when omitted. */
  title?: string
  primary: number
  metrics?: readonly GameResultMetric[]
  /** Whether this ending calls for the platform's celebration animation. */
  celebrate: boolean
  /** Whether this ending may be compared with the leaderboard board it belongs to. */
  ranked: boolean
  /** Launch a fresh board using the current game's mode and settings. */
  newGame?: () => void | Promise<void>
}

/** One already-validated attempt result. Board identity is not here. */
export interface GameResult {
  value: number
  unit: LeaderboardValueUnit
  lowerIsBetter: boolean
  aids?: unknown
  rulesVersion: number
  /** Exact starting puzzle for the cooldown. Default: hash of the level content. */
  puzzleContent: string
  seedCode?: string
}

/**
 * An additional result for a board the game selects itself, such as a milestone
 * time. Primary results still use the platform-owned board assignment.
 */
export interface GameBoardResult extends GameResult {
  board: LeaderboardBoardKey
}

export interface GameLeaderboard<Level extends GameLevel, Attempt extends GameAttempt, Rules extends GameRuleValues> {
  /**
   * Whether a repeat of the same exact puzzle is hidden for the platform
   * cooldown window. Default: true. Set false when a score result varies
   * between runs of the same start and every completion should post.
   */
  cooldown?: boolean
  /** Optional Quick Play boards. Omit for level-only games. */
  quickBoards?: readonly LeaderboardBoardKey[]
  /** Optional; default is one level board per exact revision. */
  board?(level: Level): LeaderboardBoardKey
  /** Required only if old board-key strings must remain parseable. */
  parseBoard?(key: string): LeaderboardBoardKey | undefined
  /** The primary result, recorded when the attempt completes. */
  result(level: Level, attempt: Attempt, rules: Rules): GameResult
  /**
   * Additional results that may become eligible before the attempt completes,
   * such as a time to a milestone. The platform evaluates these for every
   * accepted attempt and stores each result at most once per save and board.
   * The primary result still records only when the attempt completes.
   */
  extraResults?(level: Level, attempt: Attempt, rules: Rules): readonly GameBoardResult[]
}

/**
 * Game-owned presentation facts for shared surfaces. Values are data only;
 * the platform stores and renders them, and game phases declare their keys in
 * the cartridge manifest's presentationFacts list.
 */
export interface GamePresentation<Level extends GameLevel = GameLevel> {
  /** Facts for one generated, built-in or pack level. */
  level?(level: Level): PresentationFacts | undefined
  /** Facts for one pack revision. */
  pack?(pack: PackRevision): PresentationFacts | undefined
}

export interface GameDefinition<
  Level extends GameLevel = GameLevel,
  Attempt extends GameAttempt = GameAttempt,
  Rules extends GameRuleValues = GameRuleValues,
  Options = Record<string, never>,
> {
  contractVersion: typeof gameContractVersion
  id: string
  meta: GameMetadata
  /** The game's declared main measurement for every result sheet. */
  scoring: GameScoring
  play: GamePlay<Level, Attempt, Rules>
  /** Optional: a game with no generator can still ship packs and saves. */
  generation?: GameGeneration<Options, Level>
  /** Optional: pack authoring, built-in packs and pack levels. */
  packs?: GamePacks<Level, Rules>
  /** Optional data-only facts for level and pack surfaces. */
  presentation?: GamePresentation<Level>
  /** Optional: default elapsedMs, lower-is-better, level boards. */
  leaderboard?: GameLeaderboard<Level, Attempt, Rules>
  preferences?: z.ZodObject
  /** Optional overrides. Usually omitted. */
  challenge?: {
    /** Daily default generation options; defaults to generation.options.defaults. */
    options?: Options
    /** Daily default rules; defaults to play.rules.defaults. */
    rules?: Rules
    /**
     * Extra challenge groups. A group with the same key as a generation field
     * refines that field's challenge defaults and choice dependencies.
     */
    optionGroups?: readonly GameOptionGroup[]
  }
}

/** A stored level row, shared by packs, Quick Play and challenges. */
export interface StoredLevel extends GameLevel {
  grid?: string | null
  difficulty?: string | null
  content?: unknown
}

/**
 * A typed rule failure from a game package. A code that is present in the
 * platform apiMessages catalog is a shared platform rule; any other code is
 * game-owned and must have an English message keyed by the code in that game's
 * locale resources. The platform maps the failure to its validation envelope.
 */
export class GameRuleError extends Error {
  constructor(public code: string, public values?: Record<string, unknown>) {
    super(code)
    this.name = 'GameRuleError'
  }
}

export interface RegisteredGame {
  definition: GameDefinition<any, any, any, any>
}

export interface GameRegistry {
  all(): readonly RegisteredGame[]
  get(id: string): RegisteredGame | undefined
  /** Games with a generator and save validation; used by Quick Play and challenges. */
  challengeCapable(): readonly RegisteredGame[]
}

/**
 * Validate a registry at startup. A malformed definition fails fast instead of
 * surfacing as a first-request error. The platform owns ids, sources and boards;
 * this check catches a game that tries to take them over.
 */
export function validateGameRegistry(games: readonly RegisteredGame[]): void {
  const ids = new Set<string>()
  for (const registered of games) {
    const { definition } = registered
    if (definition.contractVersion !== gameContractVersion)
      throw new Error('game_contract_invalid: ' + definition.id + ' has an unsupported contract version')
    if (!definition.id || definition.id !== definition.meta.id)
      throw new Error('game_contract_invalid: game id does not match metadata for ' + definition.id)
    if (ids.has(definition.id))
      throw new Error('game_contract_invalid: duplicate game id ' + definition.id)
    ids.add(definition.id)
    if (!definition.play?.save?.schema || !definition.play.save.create || !definition.play.save.validate)
      throw new Error('game_contract_invalid: ' + definition.id + ' has no save contract')
    if (!definition.scoring?.label || !['time', 'number'].includes(definition.scoring.format) ||
        typeof definition.scoring.lowerIsBetter !== 'boolean')
      throw new Error('game_contract_invalid: ' + definition.id + ' has no primary scoring model')
    if (definition.packs) {
      if (!definition.packs.schemas)
        throw new Error('game_contract_invalid: ' + definition.id + ' has no pack schemas')
      for (const builtIn of definition.packs.builtIn) {
        if (!builtIn.id || !Number.isInteger(builtIn.revision) || builtIn.revision < 1)
          throw new Error('game_contract_invalid: ' + definition.id + ' has an invalid built-in pack')
        if (builtIn.data.game !== definition.id)
          throw new Error('game_contract_invalid: built-in pack game mismatch for ' + definition.id)
      }
    }
  }
}
