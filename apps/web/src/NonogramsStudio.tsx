import { BrandSelect } from './BrandSelect.js'
import { useLayoutEffect, type CSSProperties } from 'react'
import {
  createNonogramAttempt, gridSizeSchema, nonogramPacks, nonogramsId, sameNonogramLevel,
  type NonogramEntry, type NonogramLevel, type NonogramRules,
} from '../../../packages/nonograms/src/contracts.js'
import { fromPicture, randomSizes, solveByDeduction } from '../../../packages/nonograms/src/puzzles.js'
import type { LevelReview, StudioEditorProps, StudioGame, StudioTrialProps } from './game-studio.js'
import { StudioRuleFields, type RuleGroup } from './StudioRuleFields.js'
import { StudioDisclosure } from './StudioDisclosure.js'
import { useT } from './i18n.js'
import Nonograms from './Nonograms.js'
import { nonogramPresentation } from './nonograms-web.js'
import PackStudio, { type PackStudioProps } from './PackStudio.js'

function blank(size: number) {
  return Array<string>(size).fill('.'.repeat(size))
}

function review(entry: NonogramEntry): LevelReview {
  return entry.content.rows.some(runs => runs[0] > 0) && solveByDeduction(entry.content)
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

function Editor({ level, rules, update, trial, onCheck }: StudioEditorProps) {
  const t = useT()
  const entry = level as NonogramEntry
  const key = checkKey(entry)
  const { ready, status } = review(entry)
  useLayoutEffect(() => onCheck(key, { ready, status }), [key, onCheck, ready, status])
  const size = entry.content.rows.length
  const solution = entry.picture ? undefined : solveByDeduction(entry.content)?.cells
  const picture = entry.picture ?? (solution ? Array.from({ length: size }, (_, row) =>
    solution.slice(row * size, (row + 1) * size).map(cell => cell === 1 ? '#' : '.').join('')) : blank(size))

  function draw(pixels: string[]) {
    const patch = { ruleset: 1 as const, content: fromPicture(pixels), picture: pixels }
    update(patch)
  }

  return <div className="panel padded pack-form">
    <label>{t('Puzzle title')}<input maxLength={100} value={entry.title}
      onChange={event => update({ title: event.target.value })}/></label>
    <label>{t('Grid size')}<BrandSelect value={size} onChange={event => {
      const next = gridSizeSchema.parse(Number(event.target.value))
      if (picture.some(row => row.includes('#')) && !window.confirm(t('Changing the grid size clears the drawing. Continue?'))) return
      draw(blank(next))
    }}>
      {randomSizes.map(value => <option key={value} value={value}>{value} × {value}</option>)}
    </BrandSelect></label>
    <h2>{t('Draw the puzzle')}</h2>
    <div className="nonogram-editor" role="group" aria-label={t('Draw the puzzle')}
      style={{ '--columns': size } as CSSProperties}>
      {picture.flatMap((line, row) => Array.from(line, (pixel, column) => {
        const filled = pixel === '#'
        return <button key={row * size + column} type="button" className="nonogram-cell"
          data-mark={filled ? 1 : 0} aria-pressed={filled}
          aria-label={t('Row {row}, column {column}', { row: row + 1, column: column + 1 })}
          onClick={() => draw(picture.map((text, index) =>
            index === row ? text.slice(0, column) + (filled ? '.' : '#') + text.slice(column + 1) : text))}/>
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
  const session = { id: level.id, revision: 0, data: createNonogramAttempt(level as NonogramLevel, pack),
    profile, updated: Date.now(), archived: false, dirty: false }
  return <Nonograms level={level} pack={pack} session={session} trial testMode
    preferences={{}} reader={reader} persist={async () => {}} leave={leave} reset={leave}/>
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
