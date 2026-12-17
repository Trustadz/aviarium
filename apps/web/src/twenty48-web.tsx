import { Twenty48Example } from './Twenty48Guide.js'
import { lazy, useState } from 'react'
import { twenty48 } from '../../../packages/game-2048/src/metadata.js'
import {
  createTwenty48Attempt, quickPlayVersion, quickTwenty48,
  type Twenty48Level, type Twenty48Save,
} from '../../../packages/game-2048/src/contracts.js'
import { twenty48BoardKey } from '../../../packages/game-2048/src/leaderboards.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import { randomId } from './random.js'
import { knownMessage, useT, type Translate } from './i18n.js'
import type { GameMenuContext, WebGame } from './game-web.js'
import { QuickPlayCard } from './QuickPlay.js'
import { Twenty48Preview } from './Twenty48Preview.js'
import twenty48CardArt from './art/game-menu/library-cards/2048-card-art.svg'
import twenty48AppIcon from './art/game-menu/app-icons/2048.svg'
import twenty48DarkAppIcon from './art/game-menu/app-icons/2048-dark.svg'
import twenty48ContinueArt from './art/game-menu/continue-cards/2048.webp'
import twenty48Mascot from './art/game-menu/mascots/2048-mascot.svg'

function title(t: Translate, level: GameLevel) {
  return level.source === 'Generated' || level.source === 'Challenge'
    ? knownMessage(t, level.title) : level.title
}

function NewGame({ canPlay, launch, perform }: GameMenuContext) {
  const t = useT()
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  return <QuickPlayCard actionLabel={t('New game')} busyLabel={t('Preparing board…')}
    busy={busy} disabled={!canPlay} problem={problem || undefined}
    onSubmit={() => {
      if (!canPlay || busy) return
      setBusy(true); setProblem('')
      perform(async () => {
        try {
          await launch(quickTwenty48(randomId(), quickPlayVersion))
        } catch (error) {
          setProblem(error instanceof Error ? error.message : 'Could not start the game.')
        } finally { setBusy(false) }
      })
    }}/>
}

function twenty48Tags(t: Translate, row: LeaderboardStanding) {
  const aids = row.aids as { reached2048?: boolean; moves?: number } | null | undefined
  return [
    ...(aids?.reached2048 ? [{ label: t('Reached 2048'), tone: 'praise' as const }] : []),
    ...(typeof aids?.moves === 'number' ? [{ label: t('{count, plural, one {# move} other {# moves}}', { count: aids.moves }), tone: 'muted' as const }] : []),
  ]
}

export const twenty48Web: Omit<WebGame, 'url'> = {
  ...twenty48,
  description: 'Slide tiles, merge equal numbers, and reach 2048.',
  theme: 'twenty48-theme', mascot: twenty48Mascot, continueArt: twenty48ContinueArt, cardArt: twenty48CardArt, appIcon: twenty48AppIcon, darkAppIcon: twenty48DarkAppIcon,
  connectMessage: 'Connect to install 2048 on this device.',
  guide: [
    { title: 'The goal', paragraphs: [
      'Slide all the tiles together. When equal tiles meet, they merge and double in value. Keep merging until you make a 2048 tile.',
    ], Example: Twenty48Example },
    { title: 'Score and time', paragraphs: [
      'Every merge adds the new tile value to your score. The best score is your highest completed run. The time to your first 2048 tile is recorded for the goal celebration.',
      'Reaching 2048 does not end the run. Keep going for a higher score. The run ends when the board is full and no neighbouring tiles can merge.',
    ] },
    { title: 'Use the controls', paragraphs: [
      'Use the arrow keys or W A S D, or swipe on the board. A new tile appears after every move that changes the board.',
      'Use Continue from the game menu to resume an unfinished run. Moves are permanent.',
      'Choose Play a seed to use a shared starting board. The same seed and the same moves produce the same new tiles.',
    ] },
  ],
  Player: lazy(() => import('./Twenty48.js')),
  menu: context => <NewGame {...context}/>,
  playOptions: [],
  seed: {
    generate: async seed => quickTwenty48(seed, quickPlayVersion),
    summary: (t) => t('Classic'),
  },
  sample: () => quickTwenty48('preview', quickPlayVersion),
  preview: (level, data, thumbnail) => <Twenty48Preview level={level as Twenty48Level | undefined}
    attempt={data as Twenty48Save | undefined} thumbnail={thumbnail}/>,
  levelTitle: title,
  resultDetail: (t, _level, data) => t('Score {score}', { score: (data as Twenty48Save).score }),
  progress: (t, data) => {
    const save = data as Twenty48Save
    return t('Score {score} · highest tile {tile}', { score: save.score, tile: Math.max(0, ...save.board) })
  },
  createAttempt: async (level, _pack, playOptions) => createTwenty48Attempt(level as Twenty48Level, playOptions),
  mutationExtras: input => {
    const level = input as Twenty48Level | undefined
    if (level?.source !== 'Generated' || !level.seed) return undefined
    return { quickPlay: { seed: level.seed, version: level.generatorVersion ?? quickPlayVersion } }
  },
  favorite: 'favorite2048',
  history: true,
  leaderboards: {
    boardHref: level => '/games/2048/leaderboards/board/'
      + encodeURIComponent(twenty48BoardKey(level as Twenty48Level).key),
    tags: twenty48Tags,
  },
}
