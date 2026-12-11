import { NonogramExample } from './NonogramGuide.js'
import { lazy, useState } from 'react'
import {
  createNonogramAttempt, gridSizeSchema, nonogramsId, quickNonogram, quickDescriptor,
  type NonogramEntry, type NonogramLevel, type NonogramRules, type NonogramSave, type QuickDescriptor,
} from '../../../packages/nonograms/src/contracts.js'
import { difficultyLabels, type DifficultyLabel } from '../../../packages/nonograms/src/difficulty/config.js'
import { randomDifficulties } from '../../../packages/nonograms/src/puzzles.js'
import workerUrl from './nonogram-quick-worker.ts?worker&url'
import { nonogramBoardKey } from '../../../packages/nonograms/src/leaderboards.js'
import { knownMessage, useT, type Translate } from './i18n.js'
import { randomId } from './random.js'
import nonogramsCardArt from './art/game-menu/library-cards/nonograms-card-art.svg'
import nonogramsAppIcon from './art/game-menu/app-icons/nonograms.svg'
import nonogramsDarkAppIcon from './art/game-menu/app-icons/nonograms-dark.svg'
import nonogramsMascot from './art/game-menu/mascots/nonograms-mascot.svg'
import type { GameMenuContext, WebGame } from './game-web.js'
import { QuickPlayCard } from './QuickPlay.js'
import type { PackPresentation } from './GamePacks.js'
import { effectiveChapterRules, type PackChapter } from '../../../packages/game-sdk/src/packs.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import { NonogramsPreview } from './NonogramsPreview.js'
import { displayTime } from './SudokuMenu.js'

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
  detail: (_t, level) => {
    const { rows, columns } = (level as NonogramLevel).content
    return rows.length + ' × ' + columns.length
  },
  details: () => undefined,
  chapterDetails: () => undefined,
  ruleLabels: (t, _pack, chapter) => {
    const rules = chapter.rules as NonogramRules
    return [t(rules.inOrder ? 'In order' : 'Pick & choose'),
      !rules.hints && t('No hints'),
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

function QuickPlay({ canPlay, profile, preferences, updatePreferences, launch, perform }: GameMenuContext) {
  const t = useT()
  const key = 'aviarium:nonograms-options:' + profile
  const [options, setOptions] = useState<{ difficulty: DifficultyLabel }>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as { difficulty?: unknown; size?: unknown } | null
      const difficulty = difficultyLabels.find(value => value === saved?.difficulty)
      if (difficulty) return { difficulty }
    } catch { /* Use the starting difficulty if storage is unavailable. */ }
    return { difficulty: 'Medium' }
  })
  const [busy, setBusy] = useState(false)
  function update(next: { difficulty: DifficultyLabel }) {
    setOptions(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* The current selection stays usable. */ }
  }
  const timer = Boolean(preferences.nonogramTimer ?? true)
  const hints = Boolean(preferences.nonogramHints ?? true)
  const summary = t('Hints') + ' ' +
    (hints ? t('On').toLocaleLowerCase() : t('Off').toLocaleLowerCase()) + ' · ' +
    t('Timer') + ' ' + (timer ? t('On').toLocaleLowerCase() : t('Off').toLocaleLowerCase())
  return <QuickPlayCard primary={{
    key: 'difficulty', label: t('Difficulty'), value: options.difficulty,
    choices: difficultyLabels.map(value => ({ value, label: t(value) })),
    disabled: busy,
    onChange: value => {
      const difficulty = difficultyLabels.find(item => item === value)
      if (difficulty) update({ difficulty })
    },
  }} options={[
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
          const level = await prepareQuick({ seed: randomId(), difficulty: options.difficulty, version: 2 })
          if (!level) throw new Error('No random puzzle found. Try again.')
          await launch(level, { playOptions: { nonogramTimer: timer, nonogramHints: hints } })
        } finally { setBusy(false) }
      })
    }}/>
}

export const nonogramsWeb: Omit<WebGame, 'url'> = {
  id: nonogramsId, title: 'Nonograms', description: 'Use row and column clues to reveal a picture.',
  studioDescription: 'Draw Nonograms and publish them in puzzle packs.',
  tags: ['Logic', 'Picross'], eReader: true, input: ['keyboard', 'pointer', 'touch'], theme: 'nonogram-theme',
  mascot: nonogramsMascot, cardArt: nonogramsCardArt, appIcon: nonogramsAppIcon, darkAppIcon: nonogramsDarkAppIcon,
  connectMessage: 'Connect to install Nonograms on this device.',
  guide: [
    { title: 'The goal', paragraphs: [
      'Reveal a picture by filling some squares and leaving the others blank. The numbers beside a row or above a column tell you how many filled squares go together.',
      'Read row clues from left to right and column clues from top to bottom. A clue of 2 1 means two filled squares together, then at least one blank, then one filled square. A 0 means every square in that line is blank.',
      'A row or column clue changes color once its filled squares form exactly the groups it asks for. That confirms the clue is fulfilled, not that the squares are part of the picture.',
    ], Example: NonogramExample },
    { title: 'Use the controls', paragraphs: [
      'Choose Fill to draw the picture, Mark blank to put an × where you know a square stays empty, or Erase to clear either mark. The picture is solved as soon as the filled squares match all clues. Marking blanks is optional.',
      'Drag across the grid to mark several squares. Start on a matching mark to clear those marks. Fill and Mark blank preserve each other’s marks. Use Erase to clear either kind. Undo reverses one stroke.',
      'With a keyboard, use the arrow keys to move between squares, Space to use the selected tool, and X to mark a blank.',
    ] },
    { title: 'Use hints', paragraphs: [
      'Hint opens a panel that points out a row or column. Ask it to highlight the squares the clues force, then reveal one square you can fill or cross out. The hint stays open while you mark squares, so you can re-read it. Each step has its own eight-second cooldown, and some packs turn them off.',
      'Hints are informational: they are saved with the puzzle and shown when you finish, but they never change your leaderboard rank.',
    ] },
  ],
  Player: lazy(() => import('./Nonograms.js')),
  Studio: lazy(() => import('./NonogramsStudio.js')),
  packs: nonogramPresentation,
  menu: context => <QuickPlay {...context}/>,
  playOptions: [
    { key: 'nonogramHints', label: 'Hints', default: true },
    { key: 'nonogramTimer', label: 'Show timer', default: true },
  ],
  seed: {
    versions: [1, 2],
    generate: async (seed, board, version = 2) => {
      if (version === 1) {
        const size = gridSizeSchema.parse(Number(board.size))
        const difficulty = randomDifficulties.find(value => value === board.difficulty)
        if (!difficulty) throw new Error('This seed code has options this game cannot use.')
        const level = await prepareQuick({ seed, size, difficulty, version: 1 })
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
      return board.size ? difficulty + ' · ' + board.size + ' × ' + board.size : difficulty
    },
  },
  preview: (level, data, thumbnail) => <NonogramsPreview puzzle={(level as NonogramLevel | undefined)?.content}
    marks={(data as NonogramSave | undefined)?.board} thumbnail={thumbnail}/>,
  levelTitle: title,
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
      ? { seed: level.seed, size: level.content.rows.length, difficulty: level.difficulty, version: 1 }
      : { seed: level.seed, difficulty: level.difficulty, version: 2 }
    const parsed = quickDescriptor.safeParse(descriptor)
    return parsed.success ? { quickPlay: parsed.data } : undefined
  },
  favorite: 'favoriteNonograms',
  history: true,
  leaderboards: { boardHref: level => '/games/nonograms/leaderboards/board/' + encodeURIComponent(nonogramBoardKey(level as NonogramLevel).key) },
}
