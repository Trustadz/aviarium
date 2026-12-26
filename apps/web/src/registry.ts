import type { ComponentType } from 'react'
import { createElement } from 'react'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import { generatedGameMetadata } from '../../../packages/cartridge-sdk/src/generated-game-meta.js'
import type { GeneratedGameMetadata } from '../../../packages/cartridge-sdk/src/game-meta.js'
import type { CartridgeLocaleResources, CartridgeManifest, GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GuideExampleProps, GuideSection } from './GameGuide.js'
import type { GamePlayOption, GameQuickPlayField, WebGame, WebGameAdapter } from './game-web.js'
import type { Message } from './messages.js'
import { cartridgeAsset } from './cartridge-assets.js'
import { CartridgeGuideExample } from './CartridgeGuideExample.js'
import { gameText } from './cartridge-text.js'
import { isRuntimeMigrated } from './cartridge-runtime.js'
import {
  defaultConnectMessage, defaultContinueLabel, defaultFavoriteKey, defaultLevelTitle, defaultResultDetail,
  runtimePackPresentation,
} from './game-defaults.js'
import { minesweeperDemos, minesweeperWeb } from './minesweeper-web.js'
import { twenty48Demos, twenty48Web } from './twenty48-web.js'
import { zipDemos, zipWeb } from './zip-web.js'

interface WebCartridgeAdapter {
  game: WebGameAdapter
  demos: Readonly<Record<string, ComponentType<GuideExampleProps>>>
}

const adapters: Readonly<Record<string, WebCartridgeAdapter>> = {
  '2048': { game: twenty48Web, demos: twenty48Demos },
  zip: { game: zipWeb, demos: zipDemos },
  minesweeper: { game: minesweeperWeb, demos: minesweeperDemos },
}

function guideSections(manifest: CartridgeManifest, locales: CartridgeLocaleResources,
  demos: Readonly<Record<string, ComponentType<GuideExampleProps>>>): GuideSection[] | undefined {
  if (!manifest.guide) return undefined
  return manifest.guide.sections.map(section => ({
    title: gameText(section.title, locales),
    paragraphs: section.paragraphs.map(paragraph => gameText(paragraph, locales)),
    ...(section.demo ? { Example: demos[section.demo] } : {}),
  }))
}

function runtimeGuideSections(manifest: CartridgeManifest, locales: CartridgeLocaleResources): GuideSection[] | undefined {
  if (!manifest.guide) return undefined
  return manifest.guide.sections.map(section => ({
    title: gameText(section.title, locales),
    paragraphs: section.paragraphs.map(paragraph => gameText(paragraph, locales)),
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
    label: gameText(option.label, locales) as Message,
    default: option.default,
  }))
}

function quickPlay(manifest: CartridgeManifest, locales: CartridgeLocaleResources):
  { fields: readonly GameQuickPlayField[]; defaults: Record<string, string | number | boolean> } {
  return {
    fields: manifest.options.quickPlay.fields.map(field => ({
      key: field.key,
      label: gameText(field.label, locales),
      ...(field.requires ? { requires: field.requires } : {}),
      choices: field.choices.map(choice => ({
        value: choice.value,
        label: choice.label ? gameText(choice.label, locales) : String(choice.value) as Message,
        ...(choice.requires ? { requires: choice.requires } : {}),
        ...(choice.beta ? { beta: choice.beta } : {}),
      })),
    })),
    defaults: manifest.options.quickPlay.defaults ?? {},
  }
}

function menuActions(manifest: CartridgeManifest, locales: CartridgeLocaleResources) {
  return manifest.menuActions.map(action => ({ id: action.id, label: gameText(action.label, locales) }))
}

function artwork(manifest: CartridgeManifest) {
  const paths = manifest.artwork
  return {
    mascot: paths.mascot ? cartridgeAsset(paths.mascot) : undefined,
    cardArt: cartridgeAsset(paths.cardArt),
    darkCardArt: paths.darkCardArt ? cartridgeAsset(paths.darkCardArt) : undefined,
    appIcon: cartridgeAsset(paths.appIcon),
    darkAppIcon: paths.darkAppIcon ? cartridgeAsset(paths.darkAppIcon) : undefined,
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

function compose(entry: GeneratedCartridge): WebGame {
  const { manifest, locales } = entry
  const adapter = adapters[manifest.id]
  const runtime = isRuntimeMigrated(manifest)
  if (runtime && adapter) throw new Error('cartridge_legacy_adapter_present: ' + manifest.id)
  if (!runtime && !adapter) throw new Error('cartridge_adapter_missing: ' + manifest.id)
  const metadata = (generatedGameMetadata as Record<string, GeneratedGameMetadata>)[manifest.id]
  if (!metadata) throw new Error('cartridge_metadata_missing: ' + manifest.id)
  const common = {
    ...artwork(manifest),
    id: manifest.id,
    title: gameText(manifest.title, locales) as string,
    description: gameText(manifest.description, locales),
    eReader: manifest.capabilities.optional.readerMode,
    input: manifest.input,
    beta: manifest.beta,
    theme: manifest.theme.className,
    playOptions: playOptions(manifest, locales),
    presentationFacts: manifest.presentationFacts,
    locales,
    defaultLocale: manifest.localization.default,
    scoring: metadata.scoring,
    generation: metadata.generation,
    favorite: metadata.favoriteKey ?? defaultFavoriteKey(manifest.id),
    quickPlay: quickPlay(manifest, locales),
    menuActions: menuActions(manifest, locales),
    playSeed: manifest.capabilities.optional.playSeed,
    betaPacks: manifest.betaPacks,
    guide: adapter ? guideSections(manifest, locales, adapter.demos) : runtimeGuideSections(manifest, locales),
    guideIntro: manifest.guide?.intro ? gameText(manifest.guide.intro, locales) : undefined,
    url: '/games/' + manifest.id,
  }
  if (adapter) return { ...adapter.game, ...common } as WebGame
  return {
    ...common,
    ...(manifest.capabilities.optional.packs ? { packs: runtimePackPresentation() } : {}),
    connectMessage: defaultConnectMessage(),
    levelTitle: defaultLevelTitle,
    continueLabel: defaultContinueLabel,
    resultDetail: (t, level, attempt) => defaultResultDetail(metadata.scoring, t, level, attempt),
    history: true,
    leaderboards: manifest.capabilities.optional.leaderboards ? {} : undefined,
  } as WebGame
}

export const games: readonly WebGame[] = generatedCartridges.map(entry => compose(entry as unknown as GeneratedCartridge))
export const findGame = (id: string) => games.find(game => game.id === id)
