import { NonogramExample } from './NonogramGuide.js'
import { lazy, useState } from 'react'
import { Shuffle } from 'lucide-react'
import {
  createNonogramAttempt, gridSizeSchema, nonogramsId, quickNonogram, quickDescriptor,
  type NonogramEntry, type NonogramLevel, type NonogramRules, type NonogramSave,
} from '../../../packages/nonograms/src/contracts.js'
import { randomDifficulties, randomSizes, type RandomOptions } from '../../../packages/nonograms/src/puzzles.js'
import { nonogramBoardKey } from '../../../packages/nonograms/src/leaderboards.js'
import { knownMessage, useT, type Translate } from './i18n.js'
import { randomId } from './random.js'
import type { GameMenuContext, WebGame } from './game-web.js'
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
      ...(rules.hideClueConflicts ? [t('Clue conflicts hidden')] : []),
      ...(rules.timeTrial ? [t('Always show timer')] : [])]
  },
  challenge(t, _pack, chapter, stop) {
    const defaults = chapter.rules as NonogramRules
    const rules = effectiveChapterRules(chapter as PackChapter<NonogramEntry, NonogramRules>, stop)
    return [
      Boolean(rules.hideClueConflicts) !== Boolean(defaults.hideClueConflicts) &&
        t(rules.hideClueConflicts ? 'Clue conflicts hidden' : 'Clue conflicts highlighted'),
      Boolean(rules.timeTrial) !== Boolean(defaults.timeTrial) &&
        t(rules.timeTrial ? 'Always show timer' : 'Use timer preference'),
    ].filter(Boolean).join(' · ')
  },
}

function QuickPlay({ canPlay, profile, launch, perform }: GameMenuContext) {
  const t = useT()
  const key = 'aviarium:nonograms-options:' + profile
  const [options, setOptions] = useState<RandomOptions>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
      const parsed = quickDescriptor.pick({ size: true, difficulty: true }).safeParse(saved)
      if (parsed.success) return parsed.data
    } catch { /* Use the starting options if storage is unavailable. */ }
    return { size: 10, difficulty: 'Medium' }
  })
  const [busy, setBusy] = useState(false)
  function update(next: RandomOptions) {
    setOptions(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* The current selection stays usable. */ }
  }

  return <section className="quick-play panel" aria-labelledby="nonogram-random-title">
    <form onSubmit={event => {
      event.preventDefault()
      if (!canPlay || busy) return
      setBusy(true)
      perform(async () => {
        try {
          const level = await quickNonogram({ ...options, seed: randomId(), version: 1 })
          if (!level) throw new Error('No random puzzle found. Try again.')
          await launch(level)
        } finally { setBusy(false) }
      })
    }}>
      <div className="quick-play-header"><h2 id="nonogram-random-title">{t('Quick Play')}</h2></div>
      <div className="quick-play-actions nonogram-options">
        <select aria-label={t('Grid size')} value={options.size} disabled={busy} onChange={event => {
          update({ ...options, size: gridSizeSchema.parse(Number(event.target.value)) })
        }}>
          {randomSizes.map(size => <option key={size} value={size}>{size} × {size}</option>)}
        </select>
        <select aria-label={t('Difficulty')} value={options.difficulty} disabled={busy} onChange={event => {
          const difficulty = randomDifficulties.find(value => value === event.target.value)
          if (difficulty) update({ ...options, difficulty })
        }}>
          {randomDifficulties.map(difficulty => <option key={difficulty} value={difficulty}>{t(difficulty)}</option>)}
        </select>
        <button className="primary" type="submit" disabled={!canPlay || busy}>
          <Shuffle size={17}/> {t(busy ? 'Preparing puzzle…' : 'New puzzle')}
        </button>
      </div>
    </form>
  </section>
}

export const nonogramsWeb: Omit<WebGame, 'url'> = {
  id: nonogramsId, title: 'Nonograms', description: 'Use row and column clues to reveal a picture.',
  studioDescription: 'Draw Nonograms and publish them in puzzle packs.',
  tags: ['Logic', 'Picross'], eReader: true, input: ['keyboard', 'pointer', 'touch'], theme: 'nonogram-theme',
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
  ],
  Player: lazy(() => import('./Nonograms.js')),
  Studio: lazy(() => import('./NonogramsStudio.js')),
  packs: nonogramPresentation,
  menu: context => <QuickPlay {...context}/>,
  preview: (level, data) => <NonogramsPreview puzzle={(level as NonogramLevel | undefined)?.content}
    marks={(data as NonogramSave | undefined)?.board}/>,
  levelTitle: title,
  resultDetail: (_t, _level, data) => displayTime(data.elapsedMs),
  progress: (t, attempt) => {
    const { board } = attempt as NonogramSave
    return t('{filled} of {total} cells marked', { filled: board.filter(Boolean).length, total: board.length })
  },
  createAttempt: async (level, pack) => createNonogramAttempt(level as NonogramLevel, pack),
  mutationExtras: input => {
    const level = input as NonogramLevel | undefined
    if (level?.source !== 'Generated') return
    const parsed = quickDescriptor.safeParse({ seed: level.seed, size: level.content.rows.length,
      difficulty: level.difficulty, version: level.generatorVersion })
    return parsed.success ? { quickPlay: parsed.data } : undefined
  },
  favorite: 'favoriteNonograms',
  settings: { title: 'Nonogram settings', toggles: [
    { key: 'nonogramTimer', label: 'Show timer', default: true },
  ] },
  history: true,
  leaderboards: { boardHref: level => '/games/nonograms/leaderboards/board/' + encodeURIComponent(nonogramBoardKey(level as NonogramLevel).key) },
}
