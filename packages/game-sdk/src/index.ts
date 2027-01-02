import type { PresentationFacts } from './presentation.js'

export interface GameMetadata {
  id: string
  title: string
  description: string
  eReader: boolean
  input: readonly ('keyboard' | 'pointer' | 'touch')[]
  /** The game is still being tested; the Library marks it and accounts may hide it. */
  beta?: boolean
}

export interface GameRules<Level, State, Move, Solution> {
  ruleset: number
  saveFormat: number
  create(level: Level): State
  apply(level: Level, state: State, move: Move): State
  verify(level: Level, candidate: Solution): boolean
}

export type Validation<Solution> =
  | { kind: 'invalid'; reason: string }
  | { kind: 'unsolvable' }
  | { kind: 'inconclusive'; solution?: Solution }
  | { kind: 'unique'; solution: Solution }
  | { kind: 'multiple'; solution: Solution }

export const difficulties = ['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'] as const
export type Difficulty = typeof difficulties[number]
export interface GameLevel {
  game?: string
  /**
   * Globally unique to one game in the installation. Revisions may share it;
   * another game cannot. Prefer a game-id prefix for new generated ids.
   */
  id: string
  revision: number
  ruleset: number
  title: string
  source: 'Built-in' | 'Generated' | 'Creator' | 'Challenge'
  seed?: string | null
  generatorVersion?: number | null
  pack?: { id: string; revision: number; stop: number; chapter?: string; legacyStandalone?: boolean }
  /** Data-only facts for platform surfaces; never authoritative gameplay state. */
  presentation?: PresentationFacts | null
}

export interface SaveEnvelope {
  game: string
  level: string
  levelRevision: number
  ruleset: number
  format: number
}

export {
  emptyLeaderboardPlayerSummary, emptyLeaderboardSummary, formatLeaderboardValue, leaderboardCooldownDays, leaderboardResultStatuses,
  leaderboardTopLimit, withinLeaderboardCooldown,
} from './leaderboards.js'
export type {
  LeaderboardBoardInfo, LeaderboardBoardKey, LeaderboardBoardKind, LeaderboardCooldown, LeaderboardPackStanding,
  LeaderboardPackSummary, LeaderboardPlayerResult, LeaderboardPlayerSummary, LeaderboardRecord, LeaderboardRemovalNotice, LeaderboardResultStatus, LeaderboardStanding,
  LeaderboardResultContext, LeaderboardSummary, LeaderboardValueUnit,
} from './leaderboards.js'

export { challengeChoiceEnabled, emptyChallengeStandings } from './challenges.js'
export type {
  ChallengeDayView, ChallengeGameDefinition, ChallengeGeneratedLevel, ChallengeGroupSelection, ChallengeKind, ChallengeLevelView, ChallengeOccurrenceView,
  ChallengeOptionChoice, ChallengeOptionGroup, ChallengeOptionValue, ChallengePlayerResult, ChallengePlayerSlot,
  ChallengePlayerStatus, ChallengeReplay, ChallengeResult, ChallengeSelection, ChallengeSeriesView, ChallengeSlotRecipe,
  ChallengeSlotStatus, ChallengeSlotView, ChallengeStandings,
} from './challenges.js'
export {
  betaGamesEnabled, gameSettingsKey, gameSettingsSchema, platformPreferences, showBetaGamesKey, visibleGames,
} from './preferences.js'
export type { GameSettings } from './preferences.js'
export {
  GameRuleError, gameContractVersion, validateGameRegistry,
} from './game.js'
export type {
  GameBoardResult, GameDefinition, GameGeneration, GameLeaderboard, GameOptionField, GameOptionGroup, GamePacks,
  GamePlay, GamePresentation, GameRegistry, GameResult, GameResultFormat, GameResultMetric, GameResultSubmission, GameRuleValues,
  GameScoring, GeneratedContent, RegisteredGame, SaveContext, StoredLevel,
} from './game.js'

export {
  emptyPresentationFacts, presentationFactKeyPattern, presentationFactsSchema, presentationFactsVersion,
  presentationFactSchema, presentationFactTokenPattern,
} from './presentation.js'
export type { PresentationFact, PresentationFacts } from './presentation.js'
