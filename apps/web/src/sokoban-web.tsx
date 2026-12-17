import { lazy, useState } from 'react'
import { sokoban } from '../../../packages/game-sokoban/src/metadata.js'
import {
  createSokobanAttempt, quickSokoban, sokobanGeneratorVersion, sokobanTierSchema, sokobanTiers,
  type SokobanLevel, type SokobanSave,
} from '../../../packages/game-sokoban/src/contracts.js'
import type { SokobanTier } from '../../../packages/game-sokoban/src/board.js'
import { sokobanBoardKey } from '../../../packages/game-sokoban/src/leaderboards.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import { knownMessage, useT, type Translate } from './i18n.js'
import type { Message } from './messages.js'
import type { GameMenuContext, WebGame } from './game-web.js'
import { QuickPlayCard } from './QuickPlay.js'
import { displayTime } from './SudokuMenu.js'
import { randomId } from './random.js'
import { SokobanPreview } from './SokobanPreview.js'
import { SokobanBlockedExample, SokobanPushExample, SokobanUndoExample } from './SokobanGuide.js'
import sokobanCardArt from './art/game-menu/library-cards/sokoban-banner-light.png'
import sokobanDarkCardArt from './art/game-menu/library-cards/sokoban-banner-dark.png'
import sokobanAppIcon from './art/game-menu/app-icons/sokoban.png'
import sokobanDarkAppIcon from './art/game-menu/app-icons/sokoban-dark.png'
import sokobanContinueArt from './art/game-menu/continue-cards/sokoban.webp'
import sokobanMascot from './art/game-menu/mascots/sokoban-mascot.png'
import sokobanWideArt from './art/game-menu/feature/sokoban-hero-desktop-light.png'
import sokobanDarkWideArt from './art/game-menu/feature/sokoban-hero-desktop-dark.png'
import sokobanWideArtMobile from './art/game-menu/feature/sokoban-hero-light.png'
import sokobanDarkWideArtMobile from './art/game-menu/feature/sokoban-hero-dark.png'

const difficultyKey = (profile: string) => 'aviarium:sokoban-difficulty:' + profile

function savedDifficulty(profile: string): SokobanTier {
  try {
    const value = localStorage.getItem(difficultyKey(profile))
    if (sokobanTiers.includes(value as SokobanTier)) return value as SokobanTier
  } catch { /* Use Easy if storage is unavailable. */ }
  return 'Easy'
}

function SokobanMenu({ canPlay, profile, launch, perform }: GameMenuContext) {
  const t = useT()
  const [difficulty, setDifficulty] = useState<SokobanTier>(() => savedDifficulty(profile))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')

  function choose(next: SokobanTier) {
    setDifficulty(next)
    try { localStorage.setItem(difficultyKey(profile), next) } catch { /* The current selection stays usable. */ }
  }

  function start() {
    if (!canPlay || busy) return
    setBusy(true)
    setProblem('')
    // Let the button paint its busy state before the deterministic generator
    // runs. It takes a few milliseconds on a phone-class CPU.
    window.setTimeout(() => {
      perform(async () => {
        try {
          await launch(quickSokoban(randomId(), difficulty))
        } finally {
          setBusy(false)
        }
      })
    }, 0)
  }

  return <QuickPlayCard title={t('Quick Play')} actionLabel={t('Start puzzle')}
    busyLabel={t('Preparing puzzle…')} busy={busy} disabled={!canPlay} problem={problem || undefined}
    primary={{
      key: 'difficulty', label: t('Difficulty'), value: difficulty,
      choices: sokobanTiers.map(value => ({ value, label: t(value) })),
      disabled: busy,
      onChange: value => choose(value as SokobanTier),
    }}
    onSubmit={start}/>
}

function title(t: Translate, level: GameLevel) {
  if (level.source === 'Challenge') return t('Daily challenge')
  const sokobanLevel = level as SokobanLevel
  const difficulty = sokobanTiers.includes(sokobanLevel.difficulty as SokobanTier)
    ? sokobanLevel.difficulty as SokobanTier : 'Easy'
  if (level.source === 'Generated') return t(difficulty as Message)
  return knownMessage(t, level.title)
}

function tags(t: Translate, row: LeaderboardStanding) {
  const aids = row.aids as { difficulty?: string; width?: number; height?: number; moves?: number;
    pushes?: number; undos?: number } | null | undefined
  return [
    ...(aids?.difficulty ? [{ label: t(aids.difficulty as Message), tone: 'muted' as const }] : []),
    ...(typeof aids?.width === 'number' && typeof aids.height === 'number'
      ? [{ label: aids.width + ' × ' + aids.height, tone: 'muted' as const }] : []),
    ...(typeof aids?.moves === 'number'
      ? [{ label: t('{count, plural, one {# move} other {# moves}}', { count: aids.moves }), tone: 'muted' as const }] : []),
    ...(typeof aids?.pushes === 'number'
      ? [{ label: t('{count, plural, one {# push} other {# pushes}}', { count: aids.pushes }), tone: 'muted' as const }] : []),
    ...(aids?.undos === 0
      ? [{ label: t('No undos'), tone: 'praise' as const }]
      : typeof aids?.undos === 'number'
        ? [{ label: t('{count, plural, one {# undo} other {# undos}}', { count: aids.undos }), tone: 'muted' as const }]
        : []),
  ]
}

export const sokobanWeb: Omit<WebGame, 'url'> = {
  ...sokoban,
  description: 'Push every egg into a nest. Eggs never pull.',
  theme: 'sokoban-theme', mascot: sokobanMascot, continueArt: sokobanContinueArt, cardArt: sokobanCardArt, darkCardArt: sokobanDarkCardArt,
  appIcon: sokobanAppIcon, darkAppIcon: sokobanDarkAppIcon, wideArt: sokobanWideArt,
  darkWideArt: sokobanDarkWideArt,
  wideArtMobile: sokobanWideArtMobile,
  darkWideArtMobile: sokobanDarkWideArtMobile,
  connectMessage: 'Connect to install Sokoban on this device.',
  guideIntro: 'Push every egg into a nest.',
  guide: [
    {
      title: 'Push an egg',
      paragraphs: ['Push the egg right into its nest.'],
      Example: SokobanPushExample,
    },
    {
      title: 'Blocked push',
      paragraphs: ['Try pushing right with a hedge in the way.'],
      Example: SokobanBlockedExample,
    },
    {
      title: 'Undo a move',
      paragraphs: ['Push right, then undo the move.'],
      Example: SokobanUndoExample,
    },
  ],
  Player: lazy(() => import('./Sokoban.js')),
  menu: context => <SokobanMenu {...context}/>,
  playOptions: [],
  seed: {
    generate: async (seed, board) => {
      const parsed = sokobanTierSchema.safeParse(board.difficulty)
      return quickSokoban(seed, parsed.success ? parsed.data : 'Easy')
    },
    summary: (t, board) => {
      const parsed = sokobanTierSchema.safeParse(board.difficulty)
      return t(parsed.success ? parsed.data as Message : 'Easy')
    },
    rating: async (seed, board) => {
      const parsed = sokobanTierSchema.safeParse(board.difficulty)
      const level = quickSokoban(seed, parsed.success ? parsed.data : 'Easy')
      return { tier: level.difficulty ?? 'Easy' }
    },
  },
  sample: () => quickSokoban('preview', 'Easy'),
  preview: (level, data, thumbnail) => <SokobanPreview level={level as SokobanLevel | undefined}
    attempt={data as SokobanSave | undefined} thumbnail={thumbnail}/>,
  levelTitle: title,
  resultDetail: (t, _level, data) => displayTime(data.elapsedMs),
  progress: (t, data) => t('{count, plural, one {# move} other {# moves}}', { count: (data as SokobanSave).history.length }),
  createAttempt: async (level, _pack, playOptions) => createSokobanAttempt(level as SokobanLevel, playOptions),
  mutationExtras: input => {
    const level = input as SokobanLevel | undefined
    if (!level || (level.source !== 'Generated' && level.source !== 'Challenge') || !level.seed) return undefined
    return { quickPlay: { seed: level.seed, version: level.generatorVersion ?? sokobanGeneratorVersion,
      difficulty: level.difficulty ?? 'Easy' } }
  },
  favorite: 'favoriteSokoban',
  history: true,
  leaderboards: {
    boardHref: level => '/games/sokoban/leaderboards/board/' + encodeURIComponent(sokobanBoardKey(level as SokobanLevel).key),
    tags,
  },
}
