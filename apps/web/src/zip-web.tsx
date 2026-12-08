import { lazy, useEffect, useState } from 'react'
import { zip } from '../../../packages/game-zip/src/metadata.js'
import {
  createZipAttempt, quickZip, zipGeneratorVersion, type ZipLevel, type ZipSave,
} from '../../../packages/game-zip/src/contracts.js'
import {
  generateZipPuzzle, zipShapeName, zipShapeTitles, zipTiers, type ZipShape, type ZipTier,
} from '../../../packages/game-zip/src/rules.js'
import { zipBoardKey } from '../../../packages/game-zip/src/leaderboards.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import type { LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import { knownMessage, useT, type Translate } from './i18n.js'
import type { Message } from './messages.js'
import type { GameMenuContext, WebGame } from './game-web.js'
import { QuickPlayCard } from './QuickPlay.js'
import { displayTime } from './SudokuMenu.js'
import { ZipPreview, zipPreviewSample } from './ZipPreview.js'
import { ZipExample } from './ZipGuide.js'
import { pickPoolSeed, poolSeeds, lookupSeedRating, reportSeedPlayed } from './seed-pool.js'
import { clientZipForTier } from './zip-client.js'
import zipCardArt from './art/game-menu/library-cards/zip-card-art.svg'
import zipAppIcon from './art/game-menu/app-icons/zip.svg'
import zipDarkAppIcon from './art/game-menu/app-icons/zip-dark.svg'
import zipMascot from './art/game-menu/mascots/zip-mascot.svg'

const tierKey = (profile: string) => 'aviarium:zip-tier:' + profile

const shapeMessages: Record<ZipShape, Message> = {
  square: 'Square', rectangle: 'Rectangle', diamond: 'Diamond', octagon: 'Octagon', ell: 'L-shape',
}

function savedTier(profile: string): ZipTier {
  try {
    const value = localStorage.getItem(tierKey(profile))
    if (zipTiers.includes(value as ZipTier)) return value as ZipTier
  } catch { /* Use Medium if storage is unavailable. */ }
  return 'Medium'
}

function ZipMenu({ canPlay, online, profile, launch, perform }: GameMenuContext) {
  const t = useT()
  const [tier, setTier] = useState<ZipTier>(() => savedTier(profile))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  function choose(next: ZipTier) {
    setTier(next)
    try { localStorage.setItem(tierKey(profile), next) } catch { /* The current selection stays usable. */ }
  }
  useEffect(() => {
    if (!online) return
    // Cache all five lists so the menu can still start offline after one visit.
    void Promise.all(zipTiers.map(value => poolSeeds('zip', value, zipGeneratorVersion)))
  }, [online])
  return <QuickPlayCard title={t('Quick Play')} actionLabel={t('Start puzzle')} busyLabel={t('Preparing puzzle…')}
    busy={busy} disabled={!canPlay} problem={problem || undefined}
    primary={{
      key: 'tier', label: t('Difficulty'), value: tier,
      choices: zipTiers.map(value => ({ value, label: t(value) })),
      disabled: busy,
      onChange: value => choose(value as ZipTier),
    }}
    onSubmit={() => {
      if (!canPlay || busy) return
      setBusy(true); setProblem('')
      perform(async () => {
        try {
          const pooled = await pickPoolSeed('zip', tier, zipGeneratorVersion)
          if (pooled) {
            void reportSeedPlayed('zip', pooled.seed, zipGeneratorVersion, tier, 'pregen')
            await launch(quickZip(pooled.seed, tier))
            return
          }
          // No approved pool was reachable: rate a fresh board on this device.
          const local = clientZipForTier(tier)
          if (!local?.seed) {
            // Keep the technical reason out of the player UI; admins can read
            // this code in the browser console.
            console.warn('[zip] zip_client_fallback_failed', { tier, code: 'zip_client_fallback_failed' })
            throw new Error(t("We couldn't prepare a puzzle. Try again."))
          }
          void reportSeedPlayed('zip', local.seed, zipGeneratorVersion, tier, 'played')
          await launch(local)
        } catch (error) {
          setProblem(error instanceof Error ? error.message : t('Could not prepare a puzzle.'))
        } finally { setBusy(false) }
      })
    }}/>
}

function title(t: Translate, level: GameLevel) {
  if (level.source === 'Challenge') return t('Daily challenge')
  const zipLevel = level as ZipLevel
  const tier = zipTiers.includes(zipLevel.difficulty as ZipTier) ? zipLevel.difficulty as ZipTier : undefined
  if (level.source === 'Generated' && zipLevel.content) {
    const shape = zipShapeTitles[zipShapeName(zipLevel.content)]
    return tier ? t('{difficulty} · {shape}', { difficulty: t(tier), shape: t(shape as Message) })
      : t(shape as Message)
  }
  return knownMessage(t, level.title)
}

function tags(t: Translate, row: LeaderboardStanding) {
  const aids = row.aids as { checkpoints?: number; walls?: number; undos?: number; shapeTitle?: string;
    width?: number; height?: number } | null | undefined
  return [
    ...(aids?.shapeTitle ? [{ label: t(aids.shapeTitle as Message), tone: 'muted' as const }] : []),
    ...(typeof aids?.width === 'number' && typeof aids.height === 'number'
      ? [{ label: aids.width + ' × ' + aids.height, tone: 'muted' as const }] : []),
    ...(typeof aids?.checkpoints === 'number'
      ? [{ label: t('{count, plural, one {# checkpoint} other {# checkpoints}}', { count: aids.checkpoints }), tone: 'muted' as const }]
      : []),
    ...(typeof aids?.walls === 'number'
      ? [{ label: t('{count, plural, one {# wall} other {# walls}}', { count: aids.walls }), tone: 'muted' as const }]
      : []),
    ...(aids?.undos === 0
      ? [{ label: t('No undos'), tone: 'praise' as const }]
      : typeof aids?.undos === 'number'
        ? [{ label: t('{count, plural, one {# undo} other {# undos}}', { count: aids.undos }), tone: 'muted' as const }]
        : []),
  ]
}

export const zipWeb: Omit<WebGame, 'url'> = {
  ...zip,
  description: 'Draw one unbroken line through every square and every number in order.',
  theme: 'zip-theme', mascot: zipMascot, cardArt: zipCardArt, appIcon: zipAppIcon, darkAppIcon: zipDarkAppIcon,
  connectMessage: 'Connect to install Zip on this device.',
  guide: [
    {
      title: 'The goal',
      paragraphs: [
        'Draw one continuous line that fills every square on the board. The line starts on 1 and must pass through the numbered squares in order, finishing on the last number.',
        'The line can never cross itself or revisit a square. Walls block moves between two squares, so plan the route around them.',
      ],
      Example: ZipExample,
    },
    {
      title: 'Draw and correct the line',
      paragraphs: [
        'Tap or drag from the end of the line to extend it. Drag back along the route to remove squares. To jump back to an earlier square, release the drag and tap that square; the line truncates to there. Undo removes one square and Reset returns the line to 1.',
        'On a keyboard, the arrow keys extend the line, Backspace or Delete steps back, and R resets it. Every move is saved as you play, so you can leave and continue later.',
      ],
    },
    {
      title: 'Time and results',
      paragraphs: [
        'The timer starts when the board opens and stops when the last number is the final square. Your time is posted to the leaderboard for the board\'s difficulty.',
        'A board is complete only when the whole playable area is filled and the line ends on the highest number. Finish with no undos for a clean run.',
      ],
    },
  ],
  Player: lazy(() => import('./Zip.js')),
  menu: context => <ZipMenu {...context}/>,
  playOptions: [],
  seed: {
    generate: async seed => quickZip(seed),
    summary: t => t('Shared seed'),
    rating: async seed => {
      const server = await lookupSeedRating('zip', seed, zipGeneratorVersion)
      if (server) return { tier: server.tier }
      try {
        // A pasted seed the pool has not seen yet: use the same rater locally.
        return { tier: generateZipPuzzle(seed, zipGeneratorVersion).rating.tier }
      } catch {
        console.warn('[zip] zip_seed_rating_failed', { seed, code: 'zip_seed_rating_failed' })
        return undefined
      }
    },
    played: async seed => reportSeedPlayed('zip', seed, zipGeneratorVersion),
  },
  sample: () => zipPreviewSample(),
  preview: (level, data, thumbnail) => <ZipPreview level={level as ZipLevel | undefined}
    attempt={data as ZipSave | undefined} thumbnail={thumbnail}/>,
  levelTitle: title,
  resultDetail: (t, _level, data) => displayTime(data.elapsedMs),
  progress: (t, data) => {
    const path = (data as ZipSave).path
    return t('{count} squares filled', { count: path.length })
  },
  createAttempt: async (level, _pack, playOptions) => createZipAttempt(level as ZipLevel, playOptions),
  mutationExtras: input => {
    const level = input as ZipLevel | undefined
    if (!level || (level.source !== 'Generated' && level.source !== 'Challenge') || !level.seed) return undefined
    return { quickPlay: { seed: level.seed, version: level.generatorVersion ?? zipGeneratorVersion } }
  },
  favorite: 'favoriteZip',
  history: true,
  leaderboards: {
    boardHref: level => '/games/zip/leaderboards/board/' + encodeURIComponent(zipBoardKey(level as ZipLevel).key),
    tags,
  },
}
