import type { ComponentType } from 'react'
import { generatedCartridges } from '../../../packages/cartridge-sdk/src/generated.js'
import type { CartridgeLocaleResources, CartridgeManifest, GeneratedCartridge } from '../../../packages/cartridge-sdk/src/manifest.js'
import type { GuideSection } from './GameGuide.js'
import type { GamePlayOption, WebGame, WebGameAdapter } from './game-web.js'
import type { Message } from './messages.js'
import { cartridgeAsset } from './cartridge-assets.js'
import { minesweeperDemos, minesweeperWeb } from './minesweeper-web.js'
import { nonogramsDemos, nonogramsWeb } from './nonograms-web.js'
import { sokobanDemos, sokobanWeb } from './sokoban-web.js'
import { sudokuDemos, sudokuWeb } from './sudoku-web.js'
import { twenty48Demos, twenty48Web } from './twenty48-web.js'
import { zipDemos, zipWeb } from './zip-web.js'

interface WebCartridgeAdapter {
  game: WebGameAdapter
  demos: Readonly<Record<string, ComponentType>>
}

const adapters: Readonly<Record<string, WebCartridgeAdapter>> = {
  sudoku: { game: sudokuWeb, demos: sudokuDemos },
  nonograms: { game: nonogramsWeb, demos: nonogramsDemos },
  '2048': { game: twenty48Web, demos: twenty48Demos },
  zip: { game: zipWeb, demos: zipDemos },
  minesweeper: { game: minesweeperWeb, demos: minesweeperDemos },
  sokoban: { game: sokobanWeb, demos: sokobanDemos },
}

function gameText(text: { source: 'game' | 'platform'; key: string }, locales: CartridgeLocaleResources): string {
  return text.source === 'game' ? locales.en?.[text.key] ?? text.key : text.key
}

function guideSections(manifest: CartridgeManifest, locales: CartridgeLocaleResources,
  demos: Readonly<Record<string, ComponentType>>): GuideSection[] | undefined {
  if (!manifest.guide) return undefined
  return manifest.guide.sections.map(section => ({
    title: gameText(section.title, locales) as Message,
    paragraphs: section.paragraphs.map(paragraph => gameText(paragraph, locales) as Message),
    ...(section.demo ? { Example: demos[section.demo] } : {}),
  }))
}

function playOptions(manifest: CartridgeManifest, locales: CartridgeLocaleResources): GamePlayOption[] {
  return manifest.options.playOptions.map(option => ({
    key: option.key,
    label: gameText(option.label, locales) as Message,
    default: option.default,
  }))
}

function artwork(manifest: CartridgeManifest) {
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

function compose(entry: GeneratedCartridge): WebGame {
  const { manifest, locales } = entry
  const adapter = adapters[manifest.id]
  if (!adapter) throw new Error('cartridge_adapter_missing: ' + manifest.id)
  const artworkUrls = artwork(manifest)
  return {
    ...adapter.game,
    ...artworkUrls,
    id: manifest.id,
    title: gameText(manifest.title, locales),
    description: gameText(manifest.description, locales) as Message,
    eReader: manifest.capabilities.optional.readerMode,
    input: manifest.input,
    beta: manifest.beta,
    theme: manifest.theme.className,
    playOptions: playOptions(manifest, locales),
    presentationFacts: manifest.presentationFacts,
    locales,
    defaultLocale: manifest.localization.default,
    guide: guideSections(manifest, locales, adapter.demos),
    guideIntro: manifest.guide?.intro ? gameText(manifest.guide.intro, locales) as Message : undefined,
    url: '/games/' + manifest.id,
  }
}

export const games: readonly WebGame[] = generatedCartridges.map(entry => compose(entry as unknown as GeneratedCartridge))
export const findGame = (id: string) => games.find(game => game.id === id)
