import { BrandSelect } from './BrandSelect.js'
import { useLayoutEffect, useState, type CSSProperties } from 'react'
import type { GameResultSubmission } from '../../../packages/game-sdk/src/game.js'
import {
  createNonogramAttempt, gridSizeSchema, nonogramPacks, nonogramsId, sameNonogramLevel,
  type NonogramEntry, type NonogramLevel, type NonogramRules,
} from '../../../packages/nonograms/src/contracts.js'
import { characterColors, colorCharacters, pixelColors, type PixelColor } from '../../../packages/nonograms/src/colors.js'
import {
  fromColorPicture, fromPicture, isColorPuzzle, pictureColors, pictureFromMarks, randomSizes, solvePuzzle,
} from '../../../packages/nonograms/src/puzzles.js'
import type { LevelReview, StudioEditorProps, StudioGame, StudioTrialProps } from './game-studio.js'
import { StudioRuleFields, type RuleGroup } from './StudioRuleFields.js'
import { StudioDisclosure } from './StudioDisclosure.js'
import { useT } from './i18n.js'
import Nonograms from './Nonograms.js'
import { nonogramPresentation } from './nonograms-web.js'
import { nonogramsGame } from '../../../packages/nonograms/src/game.js'
import { ResultSheet } from './ResultSheet.js'
import { colorName } from './nonogram-color.js'
import PackStudio, { type PackStudioProps } from './PackStudio.js'

function blank(size: number) {
  return Array<string>(size).fill('.'.repeat(size))
}

function review(entry: NonogramEntry): LevelReview {
  const content = entry.content
  const hasFill = isColorPuzzle(content)
    ? content.rows.some(runs => runs.length > 0)
    : content.rows.some(runs => runs[0] > 0)
  return hasFill && solvePuzzle(content)
    ? { ready: true, status: 'Valid · unique solution' }
    : { ready: false, status: 'A nonogram must be solvable by deduction.' }
}

const checkKey = (entry: NonogramEntry) => JSON.stringify(entry.content)

const ruleGroups: readonly RuleGroup[] = [
  { label: 'Player aids', fields: [
    { key: 'hints', label: 'Allow hints', kind: 'switch', fallback: true },
  ] },
  { label: 'Challenge rules', fields: [
    { key: 'hideClueConflicts', label: 'Hide clue conflicts', kind: 'switch' },
    { key: 'timeTrial', label: 'Always show timer', kind: 'switch' },
  ] },
]

function pictureFor(entry: NonogramEntry, size: number) {
  if (isColorPuzzle(entry.content)) {
    if (entry.colorPicture) return entry.colorPicture
    const solution = solvePuzzle(entry.content)?.cells
    return solution ? pictureFromMarks(entry.content, solution) : blank(size)
  }
  if (entry.picture) return entry.picture
  const solution = solvePuzzle(entry.content)?.cells
  return solution ? pictureFromMarks(entry.content, solution) : blank(size)
}

function Editor({ level, rules, update, trial, onCheck }: StudioEditorProps) {
  const t = useT()
  const entry = level as NonogramEntry
  const key = checkKey(entry)
  const { ready, status } = review(entry)
  useLayoutEffect(() => onCheck(key, { ready, status }), [key, onCheck, ready, status])
  const size = entry.content.rows.length
  const colorPuzzle = isColorPuzzle(entry.content) ? entry.content : undefined
  const color = Boolean(colorPuzzle)
  const [drawColor, setDrawColor] = useState<PixelColor>(colorPuzzle?.colors[0] ?? 'blue')
  const picture = pictureFor(entry, size)
  const hasDrawing = picture.some(row => /[^.]/.test(row))

  function draw(pixels: string[]) {
    if (color) {
      const used = pictureColors(pixels)
      const colors = used.length ? used : [drawColor]
      const patch: Partial<NonogramEntry> = {
        ruleset: 1, content: fromColorPicture(pixels, colors), colorPicture: pixels, picture: undefined,
      }
      update(patch)
    } else {
      const patch: Partial<NonogramEntry> = {
        ruleset: 1, content: fromPicture(pixels), picture: pixels, colorPicture: undefined,
      }
      update(patch)
    }
  }

  function setColors(enabled: boolean) {
    if (enabled === color) return
    if (hasDrawing && !window.confirm(t(enabled
      ? 'Turning on colors keeps your drawing and starts every filled square as the selected color. Continue?'
      : 'Turning off colors keeps the filled squares but removes every color. Continue?'))) return
    if (enabled) {
      const character = colorCharacters[drawColor]
      const pixels = picture.map(row => Array.from(row, pixel => pixel === '#' ? character : pixel).join(''))
      const used = pictureColors(pixels)
      const colors = used.length ? used : [drawColor]
      const patch: Partial<NonogramEntry> = {
        ruleset: 1, content: fromColorPicture(pixels, colors), colorPicture: pixels, picture: undefined,
      }
      update(patch)
    } else {
      const pixels = picture.map(row => Array.from(row, pixel => pixel === '.' ? '.' : '#').join(''))
      const patch: Partial<NonogramEntry> = {
        ruleset: 1, content: fromPicture(pixels), picture: pixels, colorPicture: undefined,
      }
      update(patch)
    }
  }

  function toggle(row: number, column: number) {
    const current = picture[row][column]
    const next = color
      ? current === colorCharacters[drawColor] ? '.' : colorCharacters[drawColor]
      : current === '#' ? '.' : '#'
    draw(picture.map((text, index) =>
      index === row ? text.slice(0, column) + next + text.slice(column + 1) : text))
  }

  return <div className="panel padded pack-form">
    <label>{t('Puzzle title')}<input maxLength={100} value={entry.title}
      onChange={event => update({ title: event.target.value })}/></label>
    <label>{t('Grid size')}<BrandSelect value={size} onChange={event => {
      const next = gridSizeSchema.parse(Number(event.target.value))
      if (hasDrawing && !window.confirm(t('Changing the grid size clears the drawing. Continue?'))) return
      draw(blank(next))
    }}>
      {randomSizes.map(value => <option key={value} value={value}>{value} × {value}</option>)}
    </BrandSelect></label>
    <label className="nonogram-color-toggle">
      <input type="checkbox" checked={color} onChange={event => setColors(event.target.checked)}/>
      <span>{t('Use colors')}</span>
    </label>
    <h2>{t('Draw the puzzle')}</h2>
    {color && <div className="nonogram-editor-palette" role="group" aria-label={t('Color palette')}>
      {pixelColors.map(value => <button key={value} type="button" className="nonogram-color"
        data-color={value} aria-pressed={drawColor === value}
        aria-label={t('Fill with {color}', { color: colorName(t, value) })}
        title={t('Fill with {color}', { color: colorName(t, value) })}
        onClick={() => setDrawColor(value)}>
        <span className="nonogram-color-swatch" aria-hidden="true"/>
      </button>)}
    </div>}
    <div className="nonogram-editor" role="group" aria-label={t('Draw the puzzle')}
      style={{ '--columns': size } as CSSProperties}>
      {picture.flatMap((line, row) => Array.from(line, (pixel, column) => {
        const value = color ? characterColors[pixel] : undefined
        return <button key={row * size + column} type="button" className="nonogram-cell"
          data-mark={pixel === '.' ? 0 : 1} data-color={value} aria-pressed={pixel !== '.'}
          aria-label={t('Row {row}, column {column}', { row: row + 1, column: column + 1 })}
          aria-description={value ? colorName(t, value) : undefined}
          onClick={() => toggle(row, column)}/>
      }))}
    </div>
    <label>{t('Level introduction')}<textarea rows={3} maxLength={300} value={entry.introduction ?? ''}
      onChange={event => update({ introduction: event.target.value })}/></label>
    <StudioDisclosure className="studio-level-rules" label={t('Level rules')}>
      <StudioRuleFields values={entry.rules ?? {}} defaults={rules} groups={ruleGroups}
        update={next => update({ rules: next as Partial<NonogramRules> })}/>
    </StudioDisclosure>
    <p role="status">{t(status)}</p>
    <button type="button" className="secondary" disabled={!ready} onClick={trial}>{t('Test play')}</button>
  </div>
}

function Trial({ level, pack, profile, reader, leave }: StudioTrialProps) {
  const [result, setResult] = useState<GameResultSubmission>()
  const session = { id: level.id, revision: 0, data: createNonogramAttempt(level as NonogramLevel, pack),
    profile, updated: Date.now(), archived: false, dirty: false }
  return <>
    <Nonograms level={level} pack={pack} session={session} trial testMode
      preferences={{}} reader={reader} persist={async () => {}} leave={leave} reset={leave}
      reportResult={setResult}/>
    {result && <ResultSheet result={result} scoring={nonogramsGame.scoring} reader={reader} theme="nonogram-theme"
      context="trial" handlers={{ onBackToEditor: leave }}/>}
  </>
}

const studioGame: StudioGame = {
  id: nonogramsId, title: 'Nonograms', theme: 'nonogram-theme',
  themes: [{ id: 'default', name: 'Game default' }, { id: 'cockatoos', name: 'Cockatoo sky' }],
  rules: ruleGroups,
  presentation: nonogramPresentation,
  createPack: title => ({ format: 2, game: nonogramsId, title, description: '', chapters: [{
    id: 'chapter-1', title, description: '', theme: 'default', rules: { inOrder: true }, puzzles: [],
  }] }),
  createLevel(t, previous) {
    const picture = blank(5)
    const entry: NonogramEntry = previous
      ? { ...(previous as NonogramEntry), levelId: undefined, levelRevision: undefined }
      : { title: t('Untitled puzzle'), ruleset: 1, content: fromPicture(picture), picture }
    return entry
  },
  accepts: input => nonogramPacks.draft.safeParse(input).success,
  sameLevel: (entry, rules, previous, earlierRules) => sameNonogramLevel(entry as NonogramEntry, rules, previous as NonogramEntry, earlierRules),
  checkKey: entry => checkKey(entry as NonogramEntry),
  check: async entry => review(entry as NonogramEntry),
  verified: () => ({ ready: true, status: 'Valid · unique solution' }),
  preview: entry => entry,
  Editor,
  Trial,
}

export default function NonogramsStudio(props: PackStudioProps) {
  return <PackStudio {...props} game={studioGame}/>
}
