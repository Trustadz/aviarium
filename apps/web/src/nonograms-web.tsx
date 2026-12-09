import { NonogramExample } from './NonogramGuide.js'
import { lazy, useState } from 'react'
import {
  createNonogramAttempt, gridSizeSchema, nonogramsId, quickDescriptor, quickNonogram, quickSettingsSchema,
  type NonogramEntry, type NonogramLevel, type NonogramRules, type NonogramSave,
} from '../../../packages/nonograms/src/contracts.js'
import { isColorPuzzle, randomDifficulties, randomSizes, type RandomOptions } from '../../../packages/nonograms/src/puzzles.js'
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
import type { PackRevision } from '../../../packages/game-sdk/src/packs.js'
import { effectiveChapterRules, type PackChapter } from '../../../packages/game-sdk/src/packs.js'
import type { GameLevel } from '../../../packages/game-sdk/src/index.js'
import { NonogramsPreview } from './NonogramsPreview.js'
import { displayTime } from './SudokuMenu.js'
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

type QuickOptions = Required<Pick<RandomOptions, 'size' | 'difficulty'>> & { variation: 'classic' | 'color' }

function QuickPlay({ canPlay, profile, preferences, updatePreferences, launch, perform }: GameMenuContext) {
  const t = useT()
  const key = 'aviarium:nonograms-options:' + profile
  const colorEnabled = betaGamesEnabled(preferences)
  const [options, setOptions] = useState<QuickOptions>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(key) ?? 'null')
      const parsed = quickSettingsSchema.safeParse(saved)
      if (parsed.success) return { ...parsed.data, variation: colorEnabled && parsed.data.variation === 'color' ? 'color' : 'classic' }
    } catch { /* Use the starting options if storage is unavailable. */ }
    return { size: 10, difficulty: 'Medium', variation: 'classic' }
  })
  const [busy, setBusy] = useState(false)
  const variation = colorEnabled && options.variation === 'color' ? 'color' : 'classic'
  function update(next: QuickOptions) {
    setOptions(next)
    try { localStorage.setItem(key, JSON.stringify(next)) } catch { /* The current selection stays usable. */ }
  }
  const timer = Boolean(preferences.nonogramTimer ?? true)
  const hints = Boolean(preferences.nonogramHints ?? true)
  const summary = [
    ...(colorEnabled ? [variation === 'color' ? t('Color') : t('Classic')] : []),
    t(options.difficulty),
    options.size + ' × ' + options.size,
    t('Hints') + ' ' + (hints ? t('On').toLocaleLowerCase() : t('Off').toLocaleLowerCase()),
    t('Timer') + ' ' + (timer ? t('On').toLocaleLowerCase() : t('Off').toLocaleLowerCase()),
  ].join(' · ')
  return <QuickPlayCard primary={[
    ...(colorEnabled ? [{ key: 'variation', label: t('Variation'), value: variation,
      choices: [{ value: 'classic', label: t('Classic') },
        { value: 'color', label: t('Color') + ' · ' + t('Beta') }],
      disabled: busy,
      onChange: (value: string) => {
        if (value === 'classic' || (value === 'color' && colorEnabled)) update({ ...options, variation: value })
      } }] : []),
    { key: 'difficulty', label: t('Difficulty'), value: options.difficulty,
      choices: randomDifficulties.map(value => ({ value, label: t(value) })),
      disabled: busy,
      onChange: (value: string) => {
        const difficulty = randomDifficulties.find(item => item === value)
        if (difficulty) update({ ...options, difficulty })
      } },
    { key: 'size', label: t('Grid size'), value: options.size,
      choices: randomSizes.map(size => ({ value: size, label: size + ' × ' + size })),
      disabled: busy,
      onChange: (value: string) => update({ ...options, size: gridSizeSchema.parse(Number(value)) }) },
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
          const level = await quickNonogram({ ...options, variation, seed: randomId(), version: 1 })
          if (!level) throw new Error('No random puzzle found. Try again.')
          await launch(level, { playOptions: { nonogramTimer: timer, nonogramHints: hints } })
        } finally { setBusy(false) }
      })
    }}/>
}

export const nonogramsWeb: Omit<WebGame, 'url'> = {
  id: nonogramsId, title: 'Nonograms', description: 'Use row and column clues to reveal a picture, in monochrome or color.',
  studioDescription: 'Draw monochrome or color Nonograms and publish them in puzzle packs.',
  tags: ['Logic', 'Picross'], eReader: true, input: ['keyboard', 'pointer', 'touch'], theme: 'nonogram-theme',
  mascot: nonogramsMascot, cardArt: nonogramsCardArt, appIcon: nonogramsAppIcon, darkAppIcon: nonogramsDarkAppIcon,
  connectMessage: 'Connect to install Nonograms on this device.',
  guide: [
    { title: 'The goal', paragraphs: [
      'Reveal a picture by filling some squares and leaving the others blank. The numbers beside a row or above a column tell you how many filled squares go together.',
      'Read row clues from left to right and column clues from top to bottom. A clue of 2 1 means two filled squares together, then at least one blank, then one filled square. A 0 means every square in that line is blank.',
      'A check appears in the row or column status rail once its filled squares form exactly the groups it asks for. That confirms the line is fulfilled, not that the squares are part of the picture.',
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
    { title: 'Color Nonograms', paragraphs: [
      'Some puzzles use several colors. Every clue has a number and a color, and a filled square must have the color of its run.',
      'Different colors may touch, so a color change ends one run and starts another without a blank square. Two runs of the same color still need at least one blank between them.',
      'Choose a color from the palette, then fill squares with it. Mark blank and Erase work as before. The board is solved when every line’s colored runs match its clues.',
      'Quick Play can generate a Color puzzle too. Easy uses two colors, Medium three, and Hard up to four.',
    ] },
  ],
  Player: lazy(() => import('./Nonograms.js')),
  Studio: lazy(() => import('./NonogramsStudio.js')),
  packs: nonogramPresentation,
  packIsBeta: (pack: PackRevision) => pack.data.chapters.some(chapter =>
    chapter.puzzles.some(entry => isColorPuzzle((entry as NonogramEntry).content))),
  menu: context => <QuickPlay {...context}/>,
  playOptions: [
    { key: 'nonogramHints', label: 'Hints', default: true },
    { key: 'nonogramTimer', label: 'Show timer', default: true },
  ],
  seed: {
    generate: async (seed, board) => {
      const level = await quickNonogram({ seed, size: gridSizeSchema.parse(Number(board.size)),
        difficulty: randomDifficulties.find(value => value === board.difficulty) ?? 'Medium',
        variation: board.variation === 'color' ? 'color' : 'classic', version: 1 })
      if (!level) throw new Error('Could not prepare this seed.')
      return level
    },
    summary: (t, board) => [t(board.variation === 'color' ? 'Color' : 'Classic'),
      t(randomDifficulties.find(value => value === board.difficulty) ?? 'Medium'),
      String(board.size) + ' × ' + String(board.size)].join(' · '),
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
    const parsed = quickDescriptor.safeParse({ seed: level.seed, size: level.content.rows.length,
      difficulty: level.difficulty, variation: isColorPuzzle(level.content) ? 'color' : 'classic',
      version: level.generatorVersion })
    return parsed.success ? { quickPlay: parsed.data } : undefined
  },
  favorite: 'favoriteNonograms',
  history: true,
  leaderboards: { boardHref: level => '/games/nonograms/leaderboards/board/' + encodeURIComponent(nonogramBoardKey(level as NonogramLevel).key) },
}
