import type { ComponentType, ReactNode } from 'react'
import type { GameLevel, GameMetadata } from '../../../packages/game-sdk/src/index.js'
import type { LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import type { PackRevision } from '../../../packages/game-sdk/src/packs.js'
import type { GameAttempt, PlayOptions } from '../../../packages/game-sdk/src/progress.js'
import type { GameOptionField, GameResultSubmission, GameScoring } from '../../../packages/game-sdk/src/game.js'
import type { MenuActionId } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { CartridgeLocaleResources, CartridgeOptionValue, PresentationFactDeclaration } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GameGuide } from './GameGuide.js'
import type { PackPresentation } from './GamePacks.js'
import type { Translate } from './i18n.js'
import type { Message } from './messages.js'
import type { LocalSession, ProfilePreferences } from './storage.js'

export interface GamePlayerProps {
  /** Present only for a daily-challenge claim. */
  challenge?: { occurrenceId: string; slotId: string; game: string; attemptId: string; endsAt: string
    rules?: Record<string, string | number | boolean | null> }
  /** Present when a closed challenge seed is being replayed outside the daily board. */
  replay?: { label: string; backLabel?: string }
  level: GameLevel
  pack?: PackRevision
  session: LocalSession
  preferences: ProfilePreferences
  reader: boolean
  bestMs?: number
  /** Highest completed score for this game, when the game is score-based. */
  bestScore?: number
  testMode?: boolean
  /** Submit the run's data to Aviarium's result sheet. The game never renders the sheet. */
  reportResult: (result: GameResultSubmission) => void
  /** Ask Aviarium to play the shared celebration while play is paused; resolves when play can continue. */
  celebrateMilestone?: (label?: string) => Promise<void>
  persist: (data: GameAttempt) => Promise<void>
  /** Start a new attempt at a newly generated level, such as "Play again". */
  launch?: (level: GameLevel) => Promise<void> | void
  /** Flush local completions to the server, e.g. before opening the leaderboard. */
  sync?: () => Promise<void>
  leave: () => void
  /** Leave through the canonical progress action (roadmap, menu, or editor). */
  finish?: () => void
  reset: () => void
  openSettings?: () => void
  /** Optional seed/share control rendered in the player navigation. */
  seedShare?: ReactNode
  leaderboard?: { open: () => void }
}

export interface GameMenuContext {
  profile: string
  online: boolean
  canPlay: boolean
  params: URLSearchParams
  preferences: ProfilePreferences
  updatePreferences(patch: Partial<ProfilePreferences>): void
  launch(level: GameLevel, options?: { playOptions?: PlayOptions }): Promise<void>
  perform(run: (() => Promise<unknown>) | (() => unknown)): void
}

/** One player-facing setting exposed by Quick Play and seed review. */
export interface GamePlayOption {
  key: string
  label: Message
  default: boolean
}

/** One manifest-provided Quick Play setting, resolved to translation keys. */
export interface GameQuickPlayField {
  key: string
  label: Message
  /** Conditional field visibility using the approved `requires` declaration shape. */
  requires?: Readonly<Record<string, readonly CartridgeOptionValue[]>>
  choices: readonly { value: CartridgeOptionValue; label: Message;
    requires?: Readonly<Record<string, readonly CartridgeOptionValue[]>>
    beta?: boolean }[]
}

/** Game-owned bridge from a shared seed payload to a playable generated level. */
export interface GameSeed {
  /** Seed payload versions this game can still regenerate, oldest first. */
  versions?: readonly number[]
  /** Board fields appropriate to a payload version; defaults to generation fields. */
  fields?(version: number): readonly GameOptionField[]
  generate(seed: string, board: Record<string, unknown>, version?: number): Promise<GameLevel>
  summary(t: Translate, board: Record<string, unknown>): string
  /** Optional server rating for a shared seed. */
  rating?(seed: string, board: Record<string, unknown>): Promise<{ tier: string } | undefined>
  /** Optional play report so unrated shared seeds enter the rating queue. */
  played?(seed: string, board: Record<string, unknown>): Promise<{ tier: string } | undefined>
}

/** A short, non-ranking annotation shown beside a leaderboard player name. */
export interface LeaderboardTag {
  label: string
  tone?: 'praise' | 'muted' | 'unknown'
  /** Longer explanation for a tooltip; never required to understand the label. */
  title?: string
}

export interface WebGameHeroArt {
  light: string
  dark: string
  mobileLight?: string
  mobileDark?: string
}

export interface WebGame extends GameMetadata {
  description: Message
  url: string
  theme: string
  /** Optional transparent mascot illustration beside the game title. */
  mascot?: string
  /** Optional 184px Library card illustration. */
  cardArt?: string
  /** Optional square artwork for the Continue row. */
  continueArt?: string
  /** Optional game-owned Daily Challenge artwork. */
  challengeArt?: string
  /** Optional game-owned Library Hero artwork in light and dark variants. */
  hero?: WebGameHeroArt
  /** Optional wide illustration for the guide header and Featured slide. */
  wideArt?: string
  /** Optional dark-theme variant of the wide hero/guide artwork. */
  darkWideArt?: string
  /** Optional phone-sized wide artwork for the Library hero. */
  wideArtMobile?: string
  darkWideArtMobile?: string
  /** Optional dark-theme variant of the 184px Library card illustration. */
  darkCardArt?: string
  /** Square illustration for the four-column Library view. */
  appIcon?: string
  /** Dark-theme variant of the square Library illustration. */
  darkAppIcon?: string
  /** Platform copy of the game's declared scoring model. */
  scoring: GameScoring
  /** Platform copy of the game's generator version and pool capability. */
  generation?: { version: number; pool: boolean; tiers?: readonly string[] }
  /** Player-owned presentation options exposed by Quick Play. */
  playOptions?: readonly GamePlayOption[]
  /** Manifest Quick Play fields and defaults, resolved to translation keys. */
  quickPlay?: { fields: readonly GameQuickPlayField[]; defaults: Record<string, string | number | boolean> }
  /** Manifest menu actions in contract order. */
  menuActions?: readonly { id: MenuActionId; label: Message }[]
  /** Manifest Play Seed capability; independent of the runtime preparation mode. */
  playSeed?: boolean
  /** Manifest user-facing seed-sharing capability; exact-board replay requires it. */
  seedSharing?: boolean
  /** Data-only declarations for facts rendered on shared surfaces. */
  presentationFacts?: readonly PresentationFactDeclaration[]
  /** Game-owned locale resources used for shared-surface labels. */
  locales?: CartridgeLocaleResources
  defaultLocale?: string
  /** Present when the game supports the shared seed review flow. */
  seed?: GameSeed
  guide?: Parameters<typeof GameGuide>[0]['sections']
  /** Optional one-line introduction under the How to play heading. */
  guideIntro?: Message
  packs?: PackPresentation
  /** Built-in pack IDs that are beta content within a stable game. */
  betaPacks?: readonly string[]
  Player?: ComponentType<GamePlayerProps>
  menu?(context: GameMenuContext): ReactNode
  levelTitle(t: Translate, level: GameLevel): string
  /** Short label under the game name in the Continue row; defaults to levelTitle. */
  continueLabel?(t: Translate, level: GameLevel): string | undefined
  resultDetail(t: Translate, level: GameLevel | undefined, attempt: GameAttempt): string | undefined
  progress?(t: Translate, attempt: GameAttempt): string | undefined
  share?(level: GameLevel): ReactNode
  createAttempt?(level: GameLevel, pack?: PackRevision, playOptions?: PlayOptions): Promise<GameAttempt>
  mutationExtras?(level: GameLevel | undefined): Record<string, unknown> | undefined
  favorite?: string
  connectMessage: Message
  history: boolean
  leaderboards?: {
    /** Legacy games compute board links locally; runtime games get the key from the server. */
    boardHref?(level: GameLevel): string
    /** Game-owned annotations for a stored result, such as hints used. */
    tags?(t: Translate, row: LeaderboardStanding): readonly LeaderboardTag[]
  }
}

/**
 * Fields Aviarium derives from the cartridge manifest. Executable adapters
 * keep only player, menu, preview and seed bridges until their game phase
 * moves them into an isolated cartridge runtime.
 */
export type ManifestOwnedWebGameField =
  | 'id' | 'title' | 'description' | 'eReader' | 'input' | 'beta'
  | 'theme' | 'mascot' | 'cardArt' | 'darkCardArt' | 'continueArt' | 'challengeArt'
  | 'hero' | 'wideArt' | 'darkWideArt' | 'wideArtMobile' | 'darkWideArtMobile'
  | 'appIcon' | 'darkAppIcon' | 'playOptions' | 'guide' | 'guideIntro'
  | 'presentationFacts' | 'locales' | 'defaultLocale'
  | 'scoring' | 'generation' | 'quickPlay' | 'menuActions' | 'playSeed' | 'seedSharing' | 'betaPacks'

export type WebGameAdapter = Omit<WebGame, ManifestOwnedWebGameField | 'url'>
