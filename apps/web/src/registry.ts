import { createElement } from 'react'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import { generatedGameMetadata } from '../../../packages/cartridge-sdk/src/generated-game-meta.js'
import type { GeneratedGameMetadata } from '../../../packages/cartridge-sdk/src/game-meta.js'
import type { CartridgeLocaleResources, CartridgeManifest, GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GuideExampleProps, GuideSection } from './GameGuide.js'
import type { Game, GameHeroArt, GamePlayOption, GameQuickPlayField } from './game.js'
import type { Message } from './messages.js'
import { availableGameList } from './game-catalog.js'
import { cartridgeAsset } from './cartridge-assets.js'
import { CartridgeGuideExample } from './CartridgeGuideExample.js'
import { gameText } from './cartridge-text.js'
import {
  defaultConnectMessage, defaultContinueLabel, defaultLevelTitle, defaultResultDetail,
  runtimePackPresentation,
} from './game-defaults.js'

function runtimeGuideSections(manifest: CartridgeManifest, locales: CartridgeLocaleResources): GuideSection[] | undefined {
  if (!manifest.guide) return undefined
  return manifest.guide.sections.map(section => ({
    title: gameText(section.title, locales, manifest.id),
    paragraphs: section.paragraphs.map(paragraph => gameText(paragraph, locales, manifest.id)),
    ...(section.demo ? {
      Example: (props: GuideExampleProps) => createElement(CartridgeGuideExample, {
        gameId: manifest.id, manifest, locales, demoId: section.demo!, theme: props.theme, reader: props.reader,
      }),
    } : {}),
  }))
}

function playOptions(manifest: CartridgeManifest, locales: CartridgeLocaleResources): GamePlayOption[] {
  return manifest.options.playOptions.map(option => ({
    key: option.key,
    label: gameText(option.label, locales, manifest.id) as Message,
    default: option.default,
  }))
}

function quickPlay(manifest: CartridgeManifest, locales: CartridgeLocaleResources):
  { fields: readonly GameQuickPlayField[]; defaults: Record<string, string | number | boolean> } {
  return {
    fields: manifest.options.quickPlay.fields.map(field => ({
      key: field.key,
      label: gameText(field.label, locales, manifest.id),
      ...(field.requires ? { requires: field.requires } : {}),
      choices: field.choices.map(choice => ({
        value: choice.value,
        label: choice.label ? gameText(choice.label, locales, manifest.id) : String(choice.value) as Message,
        ...(choice.requires ? { requires: choice.requires } : {}),
        ...(choice.beta ? { beta: choice.beta } : {}),
      })),
    })),
    defaults: manifest.options.quickPlay.defaults ?? {},
  }
}

function menuActions(manifest: CartridgeManifest, locales: CartridgeLocaleResources) {
  return manifest.menuActions.map(action => ({ id: action.id, label: gameText(action.label, locales, manifest.id) }))
}

function artwork(manifest: CartridgeManifest): {
  mascot?: string; cardArt: string; darkCardArt?: string; appIcon: string; darkAppIcon: string
  continueArt: string; challengeArt?: string; wideArt?: string; darkWideArt?: string
  wideArtMobile?: string; darkWideArtMobile?: string; hero?: GameHeroArt
} {
  const paths = manifest.artwork
  return {
    mascot: paths.mascot ? cartridgeAsset(paths.mascot) : undefined,
    cardArt: cartridgeAsset(paths.cardArt),
    darkCardArt: paths.darkCardArt ? cartridgeAsset(paths.darkCardArt) : undefined,
    appIcon: cartridgeAsset(paths.appIcon),
    darkAppIcon: cartridgeAsset(paths.darkAppIcon),
    continueArt: cartridgeAsset(paths.continueArt),
    challengeArt: paths.challenge ? cartridgeAsset(paths.challenge) : undefined,
    wideArt: paths.wideArt ? cartridgeAsset(paths.wideArt) : undefined,
    darkWideArt: paths.darkWideArt ? cartridgeAsset(paths.darkWideArt) : undefined,
    wideArtMobile: paths.wideArtMobile ? cartridgeAsset(paths.wideArtMobile) : undefined,
    darkWideArtMobile: paths.darkWideArtMobile ? cartridgeAsset(paths.darkWideArtMobile) : undefined,
    hero: paths.heroLight && paths.heroDark ? {
      light: cartridgeAsset(paths.heroLight),
      dark: cartridgeAsset(paths.heroDark),
      mobileLight: paths.heroMobileLight ? cartridgeAsset(paths.heroMobileLight) : undefined,
      mobileDark: paths.heroMobileDark ? cartridgeAsset(paths.heroMobileDark) : undefined,
    } : undefined,
  }
}

function compose(entry: GeneratedCartridge): Game {
  const { manifest, locales } = entry
  const metadata = (generatedGameMetadata as Record<string, GeneratedGameMetadata>)[manifest.id]
  if (!metadata) throw new Error('cartridge_metadata_missing: ' + manifest.id)
  return {
    ...artwork(manifest),
    id: manifest.id,
    title: gameText(manifest.title, locales, manifest.id) as string,
    description: gameText(manifest.description, locales, manifest.id),
    eReader: manifest.capabilities.optional.readerMode,
    input: manifest.input,
    beta: manifest.beta,
    testOnly: manifest.testOnly,
    theme: manifest.theme.className,
    playOptions: playOptions(manifest, locales),
    presentationFacts: manifest.presentationFacts,
    locales,
    defaultLocale: manifest.localization.default,
    scoring: metadata.scoring,
    generation: metadata.generation,
    preferenceKeys: metadata.preferenceKeys,
    quickPlay: quickPlay(manifest, locales),
    menuActions: menuActions(manifest, locales),
    playSeed: manifest.capabilities.optional.playSeed,
    seedSharing: manifest.capabilities.optional.seedSharing,
    betaPacks: manifest.betaPacks,
    guide: runtimeGuideSections(manifest, locales),
    guideIntro: manifest.guide?.intro ? gameText(manifest.guide.intro, locales, manifest.id) : undefined,
    url: '/games/' + manifest.id,
    ...(manifest.capabilities.optional.packs ? { packs: runtimePackPresentation() } : {}),
    connectMessage: defaultConnectMessage(),
    levelTitle: defaultLevelTitle,
    continueLabel: defaultContinueLabel,
    resultDetail: (t, level, attempt) => defaultResultDetail(metadata.scoring, t, level, attempt),
    history: manifest.menuActions.some(action => action.id === 'history'),
    leaderboards: manifest.capabilities.optional.leaderboards,
  }
}

export const games: readonly Game[] = generatedCartridges.map(entry => compose(entry as unknown as GeneratedCartridge))

/** Games the platform exposes for this deployment's environment. */
export function availableGames(testEnvironment: boolean): readonly Game[] {
  return availableGameList(games, testEnvironment)
}

export const findGame = (id: string) => games.find(game => game.id === id)
