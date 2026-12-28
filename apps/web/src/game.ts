import type { GameMetadata, GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { GameScoring } from '../../../packages/game-sdk/src/game.js'
import type { CartridgeLocaleResources, CartridgeOptionValue, PresentationFactDeclaration } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { MenuActionId } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GameAttempt } from '../../../packages/game-sdk/src/progress.js'
import type { GuideSection } from './GameGuide.js'
import type { PackPresentation } from './GamePacks.js'
import type { Translate } from './i18n.js'
import type { Message } from './messages.js'

/** One manifest-provided personal gameplay setting. */
export interface GamePlayOption {
  key: string
  label: Message
  default: boolean
}

/** One manifest-provided Quick Play field, resolved to translation keys. */
export interface GameQuickPlayField {
  key: string
  label: Message
  /** Conditional field visibility using the approved `requires` declaration shape. */
  requires?: Readonly<Record<string, readonly CartridgeOptionValue[]>>
  choices: readonly { value: CartridgeOptionValue; label: Message
    requires?: Readonly<Record<string, readonly CartridgeOptionValue[]>>
    beta?: boolean }[]
}

export interface GameHeroArt {
  light: string
  dark: string
  mobileLight?: string
  mobileDark?: string
}

/**
 * The platform's data-only view of one cartridge, composed from its manifest
 * and generated metadata. It carries presentation data and platform defaults;
 * it never contains game components, callbacks or browser presentation code.
 */
export interface Game extends GameMetadata {
  description: Message
  url: string
  theme: string
  /** Optional transparent mascot illustration beside the game title. */
  mascot?: string
  /** Optional Library card artwork. */
  cardArt: string
  /** Optional square artwork for the Continue row. */
  continueArt: string
  /** Optional game-owned Daily Challenge artwork. */
  challengeArt?: string
  /** Optional game-owned Library Hero artwork in light and dark variants. */
  hero?: GameHeroArt
  /** Optional wide illustration for the guide header and Featured slide. */
  wideArt?: string
  /** Optional dark-theme variant of the wide hero/guide artwork. */
  darkWideArt?: string
  /** Optional phone-sized wide artwork for the Library hero. */
  wideArtMobile?: string
  darkWideArtMobile?: string
  /** Optional dark-theme variant of the Library card artwork. */
  darkCardArt?: string
  /** Square illustration for the four-column Library view. */
  appIcon: string
  /** Dark-theme variant of the square Library illustration. */
  darkAppIcon: string
  /** Platform copy of the game's declared scoring model. */
  scoring: GameScoring
  /** Platform copy of the game's generator version and pool capability. */
  generation?: { version: number; pool: boolean; tiers?: readonly string[] }
  /** Game-owned preferences the runtime may receive. */
  preferenceKeys?: readonly string[]
  /** Player-owned presentation settings exposed by Game settings. */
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
  guide?: GuideSection[]
  /** Optional one-line introduction under the How to play heading. */
  guideIntro?: Message
  packs?: PackPresentation
  /** Built-in pack IDs that are beta content within a stable game. */
  betaPacks?: readonly string[]
  /** Show this game only on test-environment deployments. */
  testOnly?: boolean
  connectMessage: Message
  levelTitle(t: Translate, level: GameLevel): string
  /** Short label under the game name in the Continue row; defaults to levelTitle. */
  continueLabel?(t: Translate, level: GameLevel): string | undefined
  resultDetail(t: Translate, level: GameLevel | undefined, attempt: GameAttempt): string | undefined
  history: boolean
  leaderboards: boolean
}
