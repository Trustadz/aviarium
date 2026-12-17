import { NonogramExample } from './NonogramGuide.js'
import { lazy, useState } from 'react'
import {
  createNonogramAttempt, gridSizeSchema, nonogramsId, quickDescriptor, quickNonogram,
  type NonogramEntry, type NonogramLevel, type NonogramRules, type NonogramSave, type QuickDescriptor,
} from '../../../packages/nonograms/src/contracts.js'
import { isColorPuzzle, randomDifficulties, randomSizes } from '../../../packages/nonograms/src/puzzles.js'
import { difficultyLabels, type DifficultyLabel } from '../../../packages/nonograms/src/difficulty/config.js'
import workerUrl from './nonogram-quick-worker.ts?worker&url'
import { nonogramBoardKey } from '../../../packages/nonograms/src/leaderboards.js'
import { knownMessage, useT, type Translate } from './i18n.js'
import { randomId } from './random.js'
import type { GameMenuContext, WebGameAdapter } from './game-web.js'
import { QuickPlayCard } from './QuickPlay.js'
import type { PackPresentation } from './GamePacks.js'
import type { PackRevision } from '../../../packages/game-sdk/src/packs.js'
import { effectiveChapterRules, type PackChapter } from '../../../packages/game-sdk/src/packs.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import { NonogramsPreview } from './NonogramsPreview.js'
import { displayTime } from './format-time.js'
import { betaGamesEnabled } from '../../../packages/game-sdk/src/preferences.js'

function title(t: Translate, level: GameLevel) {
  return level.source === 'Built-in' || level.source === 'Generated' ? knownMessage(t, level.title) : level.title
}

export const nonogramPresentation: PackPresentation = {
  menuLabel: 'Nonograms menu',
  title: (t, pack) => pack.builtIn ? knownMessage(t, pack.data.title) : pack.data.title,
  description: (t, pack) => pack.builtIn ? knownMessage(t, pack.data.description) : pack.data.description,
  chapterTitle: (t, pack, chapter) => pack.builtIn ? knownMessage(t, chapter.title) : chapter.title,
  chapterDescription: (t, pack, chapter) => pack.builtIn ? knownMessage(t, chapter.description) : chapter.description,
  levelTitle: title,
  detail: (t, level) => {
    const content = (level as NonogramLevel).content
    const { rows, columns } = content
    return rows.length + ' × ' + columns.length +
      (isColorPuzzle(content) ? ' · ' + t('{count, plural, one {# color} other {# colors}}', { count: content.colors.length }) : '')
  },
  details: () => undefined,
  chapterDetails: () => undefined,
  ruleLabels: (t, _pack, chapter) => {
    const rules = chapter.rules as NonogramRules
    return [t(rules.inOrder ? 'In order' : 'Pick & choose'),
      rules.hints === false && t('No hints'),
      ...(rules.hideClueConflicts ? [t('Clue conflicts hidden')] : []),
      ...(rules.timeTrial ? [t('Always show timer')] : [])].filter((label): label is string => typeof label === 'string')
  },
  challenge(t, _pack, chapter, stop) {
    const defaults = chapter.rules as NonogramRules
    const rules = effectiveChapterRules(chapter as PackChapter<NonogramEntry, NonogramRules>, stop)
    return [
      (rules.hints === false) !== (defaults.hints === false) &&
        t(rules.hints === false ? 'No hints' : 'Hints available'),
      Boolean(rules.hideClueConflicts) !== Boolean(defaults.hideClueConflicts) &&
        t(rules.hideClueConflicts ? 'Clue conflicts hidden' : 'Clue conflicts highlighted'),
      Boolean(rules.timeTrial) !== Boolean(defaults.timeTrial) &&
        t(rules.timeTrial ? 'Always show timer' : 'Use timer preference'),
    ].filter(Boolean).join(' · ')
  },
}

async function inWorker(descriptor: QuickDescriptor): Promise<NonogramLevel | undefined> {
  const worker = new Worker(workerUrl)
  try {
    return await new Promise<NonogramLevel | undefined>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Generation timed out.')), 30_000)
      worker.onmessage = (event: MessageEvent<{ level?: NonogramLevel; error?: string }>) => {
        clearTimeout(timer)
        if (event.data.error) reject(new Error(event.data.error))
        else resolve(event.data.level)
      }
      worker.onerror = () => { clearTimeout(timer); reject(new Error('Generation worker failed.')) }
      worker.postMessage(descriptor)
    })
  } finally {
    worker.terminate()
  }
}

/** Keep puzzle generation off the rendering thread; fall back if workers are blocked. */
async function prepareQuick(descriptor: QuickDescriptor) {
  try {
    const level = await inWorker(descriptor)
    if (level) return level
  } catch { /* Fall through to the same deterministic generator on the main thread. */ }
  return quickNonogram(descriptor)
}

type QuickSize = (typeof randomSizes)[number]
type QuickOptions = { variation: 'classic' | 'color'; difficulty: DifficultyLabel; size: QuickSize }

function QuickPlay({ canPlay, profile, preferences, updatePreferences, launch, perform }: GameMenuContext) {
  const t = useT()
  const key = 'aviarium:nonograms-options:' + profile
  const colorEnabled = betaGamesEnabled(preferences)
  const [options, setOptions] = useState<QuickOptions>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Partial<QuickOptions> | null
      const variation = colorEnabled && saved?.variation === 'color' ? 'color' : 'classic'
      const size = randomSizes.find(value => value === saved?.size) ?? 10
      const difficulty = variation === 'color'
        ? randomDifficulties.find(value => value === saved?.difficulty) ?? 'Medium'
        : difficultyLabels.find(value => value === saved?.difficulty) ?? 'Medium'
      return { variation, difficulty, size }
    } catch { /* Use the starting options if storage is unavailable. */ }
    return { variation: 'classic', difficulty: 'Medium', size: 10 }
  })
  const [busy, setBusy] = useState(false)
  const variation = colorEnabled && options.variation === 'color' ? 'color' : 'classic'
  const difficultyChoices = variation === 'color' ? randomDifficulties : difficultyLabels
  function update(next: QuickOptions) {
    setOptions(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* The current selection stays usable. */ }
  }
  const timer = Boolean(preferences.nonogramTimer ?? true)
  const hints = Boolean(preferences.nonogramHints ?? true)
  // Variation, difficulty and size already have their own controls; the
  // Options summary only describes the presentation switches.
  const summary = t('Hints') + ' ' +
    (hints ? t('On').toLocaleLowerCase() : t('Off').toLocaleLowerCase()) + ' · ' +
    t('Timer') + ' ' + (timer ? t('On').toLocaleLowerCase() : t('Off').toLocaleLowerCase())
  return <QuickPlayCard primary={[
    ...(colorEnabled ? [{ key: 'variation', label: t('Variation'), value: variation,
      choices: [{ value: 'classic', label: t('Classic') },
        { value: 'color', label: t('Color') + ' · ' + t('Beta') }],
      disabled: busy,
      onChange: (value: string) => {
        if (value === 'color' && colorEnabled) {
          const difficulty = randomDifficulties.find(item => item === options.difficulty) ?? 'Medium'
          update({ ...options, variation: 'color', difficulty })
        } else if (value === 'classic') update({ ...options, variation: 'classic' })
      } }] : []),
    { key: 'difficulty', label: t('Difficulty'), value: options.difficulty,
      choices: difficultyChoices.map(value => ({ value, label: t(value) })),
      disabled: busy,
      onChange: (value: string) => {
        const difficulty = difficultyChoices.find(item => item === value)
        if (difficulty) update({ ...options, difficulty })
      } },
    ...(variation === 'color' ? [{ key: 'size', label: t('Grid size'), value: options.size,
      choices: randomSizes.map(size => ({ value: size, label: size + ' × ' + size })),
      disabled: busy,
      onChange: (value: string) => update({ ...options, size: gridSizeSchema.parse(Number(value)) }) }] : []),
  ]} options={[
    { key: 'hints', label: t('Hints'), checked: hints,
      onChange: (checked: boolean) => updatePreferences({ nonogramHints: checked }) },
    { key: 'timer', label: t('Show timer'), checked: timer,
      onChange: (checked: boolean) => updatePreferences({ nonogramTimer: checked }) },
  ]} summary={summary} actionLabel={t('Start puzzle')} busyLabel={t('Preparing puzzle…')}
    busy={busy} disabled={!canPlay}
    onSubmit={() => {
      if (!canPlay || busy) return
      setBusy(true)
      perform(async () => {
        try {
          const descriptor: QuickDescriptor = variation === 'color'
            ? { seed: randomId(), size: options.size,
              difficulty: randomDifficulties.find(item => item === options.difficulty) ?? 'Medium',
              variation: 'color', version: 1 }
            : { seed: randomId(), difficulty: options.difficulty, version: 2 }
          const level = await prepareQuick(descriptor)
          if (!level) throw new Error('No random puzzle found. Try again.')
          await launch(level, { playOptions: { nonogramTimer: timer, nonogramHints: hints } })
        } finally { setBusy(false) }
      })
    }}/>
}

export const nonogramsDemos = { goal: NonogramExample } as const

export const nonogramsWeb: WebGameAdapter = {
  connectMessage: 'Connect to install Nonograms on this device.',
  Player: lazy(() => import('./Nonograms.js')),
  packs: nonogramPresentation,
  packIsBeta: (pack: PackRevision) => pack.data.chapters.some(chapter =>
    chapter.puzzles.some(entry => isColorPuzzle((entry as NonogramEntry).content))),
  menu: context => <QuickPlay {...context}/>,
  seed: {
    versions: [1, 2],
    fields: version => version === 1
      ? [
          { key: 'difficulty', label: 'Difficulty', choices: randomDifficulties.map(difficulty => ({ value: difficulty, label: difficulty })) },
          { key: 'size', label: 'Grid size', choices: randomSizes.map(size => ({ value: size, label: size + ' × ' + size })) },
        ]
      : [{ key: 'difficulty', label: 'Difficulty', choices: difficultyLabels.map(difficulty => ({ value: difficulty, label: difficulty })) }],
    generate: async (seed, board, version = 2) => {
      if (version === 1) {
        const size = gridSizeSchema.parse(Number(board.size))
        const variation = board.variation === 'color' ? 'color' : 'classic'
        const difficulty = randomDifficulties.find(value => value === board.difficulty)
        if (!difficulty) throw new Error('This seed code has options this game cannot use.')
        const level = await prepareQuick({ seed, size, difficulty, variation, version: 1 })
        if (!level) throw new Error('Could not prepare this seed.')
        return level
      }
      const difficulty = difficultyLabels.find(value => value === board.difficulty)
      if (!difficulty) throw new Error('This seed code has options this game cannot use.')
      const level = await prepareQuick({ seed, difficulty, version: 2 })
      if (!level) throw new Error('Could not prepare this seed.')
      return level
    },
    summary: (t, board) => {
      const difficulty = knownMessage(t, String(board.difficulty ?? 'Medium'))
      if (board.variation === 'color')
        return [t('Color'), difficulty, String(board.size) + ' × ' + String(board.size)].join(' · ')
      return board.size ? difficulty + ' · ' + board.size + ' × ' + board.size : difficulty
    },
  },
  preview: (level, data, thumbnail) => <NonogramsPreview puzzle={(level as NonogramLevel | undefined)?.content}
    marks={(data as NonogramSave | undefined)?.board} thumbnail={thumbnail}/>,
  levelTitle: title,
  continueLabel: (t, level) => {
    const nonogramLevel = level as NonogramLevel
    if (nonogramLevel.source === 'Generated' && nonogramLevel.difficulty) {
      const variant = isColorPuzzle(nonogramLevel.content) ? t('Color') : t('Classic')
      return variant + '\n' + knownMessage(t, nonogramLevel.difficulty)
    }
    return title(t, level)
  },
  resultDetail: (_t, _level, data) => displayTime(data.elapsedMs),
  progress: (t, attempt) => {
    const { board } = attempt as NonogramSave
    return t('{filled} of {total} cells marked', { filled: board.filter(Boolean).length, total: board.length })
  },
  createAttempt: async (level, pack, playOptions) => createNonogramAttempt(level as NonogramLevel, pack, playOptions),
  mutationExtras: input => {
    const level = input as NonogramLevel | undefined
    if (level?.source !== 'Generated') return
    const descriptor = level.generatorVersion === 1
      ? { seed: level.seed, size: level.content.rows.length, difficulty: level.difficulty,
        variation: isColorPuzzle(level.content) ? 'color' : 'classic', version: 1 }
      : { seed: level.seed, difficulty: level.difficulty, version: 2 }
    const parsed = quickDescriptor.safeParse(descriptor)
    return parsed.success ? { quickPlay: parsed.data } : undefined
  },
  favorite: 'favoriteNonograms',
  history: true,
  leaderboards: { boardHref: level => '/games/nonograms/leaderboards/board/' + encodeURIComponent(nonogramBoardKey(level as NonogramLevel).key) },
}
