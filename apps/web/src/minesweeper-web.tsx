import { lazy, useEffect, useState } from 'react'
import {
  createMinesweeperAttempt, difficultyLabel, difficultySchema, levelDifficulty, normalizeMinesweeperSeed,
  quickMinesweeper, quickPlayVersion, seedForTier,
} from '../../../packages/game-minesweeper/src/contracts.js'
import { minesweeperBoardKey } from '../../../packages/game-minesweeper/src/leaderboards.js'
import { minesweeperPresets } from '../../../packages/game-minesweeper/src/rules.js'
import {
  minesweeperDifficulties, type MinesweeperDifficulty, type MinesweeperLevel, type MinesweeperSave,
} from '../../../packages/game-minesweeper/src/types.js'
import type { LeaderboardStanding } from '../../../packages/game-sdk/src/leaderboards.js'
import { randomId } from './random.js'
import { knownMessage, useT, type Translate } from './i18n.js'
import type { GameMenuContext, WebGameAdapter } from './game-web.js'
import type { Message } from './messages.js'
import { QuickPlayCard } from './QuickPlay.js'
import { MinesweeperPreview } from './MinesweeperPreview.js'
import { MinesweeperExample } from './MinesweeperGuide.js'
import { lookupSeedRating, pickPoolSeed, poolSeeds, reportSeedPlayed } from './seed-pool.js'
import { displayTime } from './format-time.js'

function label(t: Translate, difficulty: MinesweeperDifficulty) {
  return t(minesweeperPresets[difficulty].label)
}

function QuickPlay({ canPlay, online, profile, launch, perform }: GameMenuContext) {
  const t = useT()
  const key = 'aviarium:minesweeper-difficulty:' + profile
  const [difficulty, setDifficulty] = useState<MinesweeperDifficulty>(() => {
    const saved = localStorage.getItem(key)
    return minesweeperDifficulties.find(value => value === saved) ?? 'easy'
  })
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  useEffect(() => {
    if (!online) return
    // Cache all five tier lists so the menu can still start offline after a visit.
    void Promise.all(minesweeperDifficulties.map(value => poolSeeds('minesweeper', value, quickPlayVersion)))
  }, [online])
  return <QuickPlayCard primary={{
    key: 'difficulty', label: t('Difficulty'), value: difficulty,
    choices: minesweeperDifficulties.map(value => ({ value, label: label(t, value) })),
    disabled: busy,
    onChange: value => {
      const next = difficultySchema.safeParse(value)
      if (!next.success) return
      setDifficulty(next.data)
      try { localStorage.setItem(key, next.data) } catch { /* The current choice stays usable. */ }
    },
  }} actionLabel={t('Start sweep')} busyLabel={t('Preparing board…')} busy={busy} disabled={!canPlay}
    problem={problem || undefined}
    onSubmit={() => {
      if (!canPlay || busy) return
      setProblem('')
      setBusy(true)
      perform(async () => {
        try {
          const pooled = await pickPoolSeed('minesweeper', difficulty, quickPlayVersion)
          if (pooled) {
            void reportSeedPlayed('minesweeper', pooled.seed, quickPlayVersion, difficulty, 'pregen')
            await launch(quickMinesweeper(pooled.seed, difficulty, quickPlayVersion))
            return
          }
          // No approved pool is reachable: rate a fresh board on this device.
          const deadline = performance.now() + 900
          let local: MinesweeperLevel | undefined
          for (let attempt = 0; attempt < 4 && performance.now() < deadline; attempt += 1) {
            const level = quickMinesweeper(seedForTier(difficulty, randomId()), difficulty, quickPlayVersion)
            if (level.content.difficultyBand === difficulty) { local = level; break }
          }
          if (!local) throw new Error(t('Could not prepare a puzzle.'))
          void reportSeedPlayed('minesweeper', local.seed!, quickPlayVersion, difficulty, 'played')
          await launch(local)
        } catch (error) {
          setProblem(error instanceof Error ? error.message : 'Could not start the game.')
        } finally { setBusy(false) }
      })
    }}/>
}

function minesweeperTags(t: Translate, row: LeaderboardStanding) {
  const aids = row.aids as { flags?: number } | null | undefined
  if (typeof aids?.flags !== 'number') return []
  return [aids.flags === 0
    ? { label: t('No flags'), tone: 'praise' as const }
    : { label: t('{count, plural, one {# flag} other {# flags}}', { count: aids.flags }), tone: 'muted' as const }]
}

export const minesweeperDemos = { example: MinesweeperExample } as const

export const minesweeperWeb: WebGameAdapter = {
  connectMessage: 'Connect to install Minesweeper on this device.',
  Player: lazy(() => import('./Minesweeper.js')),
  menu: context => <QuickPlay {...context}/>,
  seed: {
    generate: async (seed, board) => {
      const parsed = difficultySchema.safeParse(board.difficulty)
      return quickMinesweeper(seed, parsed.success ? parsed.data : 'easy', quickPlayVersion)
    },
    summary: (t, board) => {
      const parsed = difficultySchema.safeParse(board.difficulty)
      return label(t, parsed.success ? parsed.data : 'easy')
    },
    rating: async (seed, board) => {
      const parsed = difficultySchema.safeParse(board.difficulty)
      const normalized = normalizeMinesweeperSeed(seed, parsed.success ? parsed.data : 'easy')
      const server = await lookupSeedRating('minesweeper', normalized.seed, quickPlayVersion)
      if (server) return { tier: difficultyLabel(server.tier) }
      try {
        const level = quickMinesweeper(normalized.seed, normalized.difficulty, quickPlayVersion)
        return { tier: difficultyLabel(level.content.difficultyBand) }
      } catch { return undefined }
    },
    played: async (seed, board) => {
      const parsed = difficultySchema.safeParse(board.difficulty)
      const normalized = normalizeMinesweeperSeed(seed, parsed.success ? parsed.data : 'easy')
      const rating = await reportSeedPlayed('minesweeper', normalized.seed, quickPlayVersion,
        normalized.difficulty, 'shared')
      return rating ? { tier: difficultyLabel(rating.tier) } : undefined
    },
  },
  sample: () => quickMinesweeper('preview', 'easy', quickPlayVersion),
  preview: (level, data, thumbnail) => <MinesweeperPreview level={level as MinesweeperLevel | undefined}
    attempt={data as MinesweeperSave | undefined} thumbnail={thumbnail}/>,
  levelTitle: (t, level) => knownMessage(t, difficultyLabel((level as MinesweeperLevel).difficulty) as Message),
  resultDetail: (t, _level, data) => t('Cleared in {time}', { time: displayTime(data.elapsedMs) }),
  progress: (t, data) => {
    const save = data as MinesweeperSave
    const mines = new Set(save.mines)
    const cleared = save.revealed.filter(cell => !mines.has(cell)).length
    return t('{flagged} of {mines} mines flagged · {cleared} cleared', {
      flagged: save.flags.length, mines: save.mineCount, cleared,
    })
  },
  createAttempt: async (level, _pack, playOptions) => createMinesweeperAttempt(level as MinesweeperLevel, playOptions),
  mutationExtras: input => {
    const level = input as MinesweeperLevel | undefined
    if (level?.source !== 'Generated' || !level.seed) return undefined
    return { quickPlay: { seed: level.seed, version: level.generatorVersion ?? quickPlayVersion,
      difficulty: levelDifficulty(level) } }
  },
  favorite: 'favoriteMinesweeper',
  history: true,
  leaderboards: {
    boardHref: level => '/games/minesweeper/leaderboards/board/'
      + encodeURIComponent(minesweeperBoardKey(level as MinesweeperLevel).key),
    tags: minesweeperTags,
  },
}
