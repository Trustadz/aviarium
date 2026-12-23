import { useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { fillsFitClues, fromPicture, matchesClues, type Cell } from '../src/puzzles.js'
import type { RuntimeTranslate } from './copy.js'
import { markValue, useNonogramStroke } from './stroke.js'

const picture = ['##.#.', '.###.', '..#..', '.###.', '..#..']
const puzzle = fromPicture(picture)
// The top row starts empty so the player can finish it; every other row is given.
const start: Cell[] = picture.flatMap((line, row) => Array.from(line, pixel => row > 0 && pixel === '#' ? 1 : 0))
const tools = [['Fill', '■', 1], ['Mark blank', '×', 2], ['Erase', '□', 0]] as const

/** How to play practice board: finish the top row, drag to paint and reset it. */
export function NonogramExample({ translate: t }: { translate: RuntimeTranslate }) {
  const [marks, setMarks] = useState<number[]>(start)
  const [tool, setTool] = useState<Cell>(1)
  const { cells, isPainting, pointerHandlers } = useNonogramStroke(marks, tool, false, setMarks)
  const solved = matchesClues(puzzle, marks as Cell[])
  const conflicts = puzzle.columns.map((runs, column) =>
    !fillsFitClues(puzzle.rows.map((_, row) => cells[row * puzzle.columns.length + column]) as Cell[], runs))

  function mark(column: number) {
    if (isPainting()) return
    setMarks(current => current.map((value, index) =>
      index === column ? markValue(value, tool, value === tool ? 0 : tool) : value))
  }

  return <>
    <p>{t('Tap or swipe across the top row to finish it. The first column needs one filled square and has none yet. The last column stays blank.')}</p>
    <div className="guide-nonogram" role="group" aria-label={t('Nonogram practice board')}>
      <div className="guide-nonogram-line" aria-hidden="true">
        <span/>
        {puzzle.columns.map((runs, column) => <span key={column} className="guide-column-clue" data-conflict={conflicts[column]}>
          {runs.map((run, index) => <span key={index}>{run}</span>)}
        </span>)}
      </div>
      {puzzle.rows.map((runs, row) => <div className="guide-nonogram-line" key={row} role="group"
        aria-label={t('Row {row}, clues {clues}', { row: row + 1, clues: runs.join(', ') })}
        {...(row === 0 ? pointerHandlers : undefined)}>
        <span className="guide-row-clue" aria-hidden="true">{runs.join(' ')}</span>
        {puzzle.columns.map((columnRuns, column) => {
          const value = cells[row * puzzle.columns.length + column]
          return row === 0
            ? <button type="button" key={column} data-mark={value} data-cell={column}
              onClick={event => { if (event.detail === 0) mark(column) }}
              aria-description={conflicts[column] ? t('Filled squares conflict with the column clues.') : undefined}
              aria-label={t('Column {column}, clues {clues}, {mark}', {
                column: column + 1, clues: columnRuns.join(', '), mark: t(value === 1 ? 'filled' : value === 2 ? 'marked blank' : 'unmarked'),
              })}>{value === 2 ? '×' : ''}</button>
            : <span key={column} data-mark={value} aria-hidden="true"/>
        })}
      </div>)}
    </div>
    <div className="guide-buttons" role="group" aria-label={t('Mark squares')}>
      {tools.map(([label, symbol, value]) => <button type="button" key={value} className="cds-button"
        aria-pressed={tool === value} onClick={() => setTool(value)}><span aria-hidden="true">{symbol}</span> {t(label)}</button>)}
    </div>
    <p className="guide-feedback" role="status">{solved ? t('Picture complete! The filled squares match all the clues.')
      : conflicts.some(Boolean) ? t('Check the underlined column clues. Those columns have filled squares that do not fit.') : ''}</p>
    <button type="button" className="cds-button cds-button--quiet" onClick={() => { setMarks(start); setTool(1) }}>
      <RotateCcw size={16} aria-hidden="true"/> {t('Reset example')}
    </button>
  </>
}

export const guideDemoContent = {
  goal: NonogramExample,
}
