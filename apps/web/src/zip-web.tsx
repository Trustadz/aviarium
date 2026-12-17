import { lazy, useEffect, useState } from 'react'
import { zip } from '../../../packages/game-zip/src/metadata.js'
import {
  createZipAttempt, quickZip, zipGeneratorVersion, type ZipLevel, type ZipSave,
} from '../../../packages/game-zip/src/contracts.js'
import {
  zipShapeName, zipShapeTitles, zipTiers, type ZipShape, type ZipTier,
} from '../../../packages/game-zip/src/rules.js'
import { generateZipPuzzle } from '../../../packages/game-zip/src/generation.js'
import { assessZipContent } from '../../../packages/game-zip/src/difficulty.js'
import { zipBoardKey } from '../../../packages/game-zip/src/leaderboards.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import { knownMessage, useT, type Translate } from './i18n.js'
import { zipResultTags } from './zip-leaderboard-tags.js'
import type { Message } from './messages.js'
import type { GameMenuContext, WebGame } from './game-web.js'
import { QuickPlayCard } from './QuickPlay.js'
import { displayTime } from './SudokuMenu.js'
import { ZipPreview, zipPreviewSample } from './ZipPreview.js'
import { ZipCorrectionExample, ZipExample } from './ZipGuide.js'
import { pickPoolSeed, warmPool, lookupSeedRating, reportSeedPlayed } from './seed-pool.js'
import { clientZipForTier, poolZipLevel, zipPoolMinimum } from './zip-client.js'
import zipCardArt from './art/game-menu/library-cards/zip-card-art.png'
import zipAppIcon from './art/game-menu/app-icons/zip.png'
import zipDarkAppIcon from './art/game-menu/app-icons/zip-dark.png'
import zipContinueArt from './art/game-menu/continue-cards/zip.webp'
import zipMascot from './art/game-menu/mascots/zip-mascot.webp'
import zipWideArt from './art/game-menu/feature/zip.webp'

const tierKey = (profile: string) => 'aviarium:zip-tier:' + profile

const shapeMessages: Record<ZipShape, Message> = {
  square: 'Square', rectangle: 'Rectangle', diamond: 'Diamond', octagon: 'Octagon', ell: 'L-shape',
  holes: 'Holes',
}

function savedTier(profile: string): ZipTier {
  try {
    const value = localStorage.getItem(tierKey(profile))
    if (zipTiers.includes(value as ZipTier)) return value as ZipTier
  } catch { /* Use Medium if storage is unavailable. */ }
  return 'Medium'
}

function ZipMenu({ canPlay, online, profile, preferences, updatePreferences, launch, perform }: GameMenuContext) {
  const t = useT()
  const [tier, setTier] = useState<ZipTier>(() => savedTier(profile))
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const hints = Boolean(preferences.zipHints ?? true)
  const timer = Boolean(preferences.zipTimer ?? true)
  const playOptions = { zipHints: hints, zipTimer: timer }
  const summary = t('Hints') + ' ' +
    (hints ? t('On').toLocaleLowerCase() : t('Off').toLocaleLowerCase()) + ' · ' +
    t('Timer') + ' ' + (timer ? t('On').toLocaleLowerCase() : t('Off').toLocaleLowerCase())
  function choose(next: ZipTier) {
    setTier(next)
    try { localStorage.setItem(tierKey(profile), next) } catch { /* The current selection stays usable. */ }
  }
  useEffect(() => {
    // Cache all five lists with their finished boards so the menu can still
    // start offline. A reconnect refreshes them; ordinary menu visits reuse
    // the cache until it ages out or is drawn down.
    void warmPool('zip', zipGeneratorVersion, zipTiers)
    const refresh = () => { void warmPool('zip', zipGeneratorVersion, zipTiers, true) }
    window.addEventListener('online', refresh)
    return () => window.removeEventListener('online', refresh)
  }, [])
  return <QuickPlayCard title={t('Quick Play')} actionLabel={t('Start puzzle')} busyLabel={t('Preparing puzzle…')}
    busy={busy} disabled={!canPlay} problem={problem || undefined}
    primary={{
      key: 'tier', label: t('Difficulty'), value: tier,
      choices: zipTiers.map(value => ({ value, label: t(value) })),
      disabled: busy,
      onChange: value => choose(value as ZipTier),
    }}
    options={[
      { key: 'hints', label: t('Hints'), checked: hints,
        onChange: (checked: boolean) => updatePreferences({ zipHints: checked }) },
      { key: 'timer', label: t('Show timer'), checked: timer,
        onChange: (checked: boolean) => updatePreferences({ zipTimer: checked }) },
    ]} summary={summary}
    onSubmit={() => {
      if (!canPlay || busy) return
      setBusy(true); setProblem('')
      perform(async () => {
        try {
          const pooled = await pickPoolSeed('zip', tier, zipGeneratorVersion, zipPoolMinimum(tier))
          if (pooled) {
            void reportSeedPlayed('zip', pooled.seed, zipGeneratorVersion, tier, 'pregen')
            await launch(await poolZipLevel(pooled, tier, zipGeneratorVersion), { playOptions })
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
          await launch(local, { playOptions })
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
    return tier ? t(tier) : t(shape as Message)
  }
  return knownMessage(t, level.title)
}

export const zipWeb: Omit<WebGame, 'url'> = {
  ...zip,
  description: 'Draw one unbroken line through every square and every number in order.',
  theme: 'zip-theme', mascot: zipMascot, continueArt: zipContinueArt, cardArt: zipCardArt, appIcon: zipAppIcon, darkAppIcon: zipDarkAppIcon,
  wideArt: zipWideArt,
  connectMessage: 'Connect to install Zip on this device.',
  guide: [
    {
      title: 'Fill the board',
      paragraphs: [
        'Start at 1 and draw one line through every square. Go through the numbers in order and make the highest number your last square.',
        'Move up, down, left, or right. Go around walls and leave any square you’ve already used alone.',
      ],
      Example: ZipExample,
    },
    {
      title: 'Draw and correct the line',
      paragraphs: [
        'Drag from the tip of the line, or tap a square next to it, to keep drawing.',
        'Changed your mind? Drag back along the line or tap an earlier square to erase everything after it. Use Undo to take back one move or Reset to start over.',
      ],
      Example: ZipCorrectionExample,
    },
  ],
  Player: lazy(() => import('./Zip.js')),
  menu: context => <ZipMenu {...context}/>,
  playOptions: [
    { key: 'zipHints', label: 'Hints', default: true },
    { key: 'zipTimer', label: 'Show timer', default: true },
  ],
  seed: {
    generate: async seed => quickZip(seed),
    summary: t => t('Shared seed'),
    rating: async seed => {
      const server = await lookupSeedRating('zip', seed, zipGeneratorVersion)
      if (server) return { tier: server.tier }
      try {
        // A pasted seed the pool has not seen yet: use the same grader locally.
        const puzzle = generateZipPuzzle(seed, zipGeneratorVersion)
        return { tier: assessZipContent(puzzle.content).tier }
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
    tags: zipResultTags,
  },
}
