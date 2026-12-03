import { useT } from './i18n.js'
import { useRef, type KeyboardEvent } from 'react'
import { bit, onDiagonal, peerGroups, sudokuGeometry, sudokuSize, type SudokuSize } from '../../../packages/sudoku/src/rules.js'
import { sudokuPulseDurationMs, type sudokuCompletionWave } from './sudoku-completion.js'

interface GridProps {
  entries: readonly number[]; givens?: readonly number[]; notes?: readonly number[]
  selected: number; select: (cell: number) => void; enter: (digit: number) => void
  activate?: (cell: number) => void; highlightedDigit?: number; heldDigit?: number; hintCell?: number; hintCells?: ReadonlySet<number>
  errors?: ReadonlySet<number>; disabled?: boolean; related?: boolean; diagonal?: boolean
  completionWave?: NonNullable<ReturnType<typeof sudokuCompletionWave>> & { id: number }
}
function cellClasses(cell: number, selected: number, given: boolean, size: SudokuSize, related = true, wrong = false, diagonal = false) {
  const { column, row, boxWidth, boxHeight } = sudokuGeometry(size)
  return ['cell', given ? 'given' : 'entry', wrong && 'wrong',
    selected === cell ? 'selected' : related && peerGroups(diagonal, size)[selected]?.includes(cell) && 'related',
    diagonal && onDiagonal(cell) && 'diagonal-cell',
    (column(cell) + 1) % boxWidth === 0 && column(cell) !== size - 1 && 'box-end',
    (row(cell) + 1) % boxHeight === 0 && row(cell) !== size - 1 && 'box-bottom',
  ].filter(Boolean).join(' ')
}

export function SudokuPreview({ grid, entries, thumbnail = false }: {
  grid?: string; entries?: readonly number[]; thumbnail?: boolean
}) {
  const previewGivens = Array.from(grid ?? '', Number)
  const previewSelection = thumbnail || entries ? -1 : previewGivens.indexOf(0)
  const size = sudokuSize((entries ?? previewGivens).length)
  const classes = ['board', entries && 'saved-board', thumbnail && 'board-thumbnail'].filter(Boolean).join(' ')
  return <div className={classes} data-size={size} aria-hidden="true">
    {(entries ?? previewGivens).map((value, cell) =>
      <span key={cell} className={cellClasses(cell, previewSelection, Boolean(previewGivens[cell]), size, !entries) +
        (thumbnail && value ? ' filled' : '')}>{thumbnail ? '' : value || ''}</span>)}
  </div>
}

export function Grid({ entries, givens, notes, selected, select, enter, activate = select, highlightedDigit, heldDigit,
  hintCell, hintCells, errors, disabled, related = true, diagonal = false, completionWave }: GridProps) {
  const t = useT()
  const { size, cells, row, column } = sudokuGeometry(sudokuSize(entries.length))
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  function key(event: KeyboardEvent<HTMLButtonElement>, cell: number) {
    if (event.ctrlKey || event.metaKey || event.altKey) return
    const offsets: Record<string, number> = { ArrowUp: -size, ArrowDown: size, ArrowLeft: -1, ArrowRight: 1 }
    if (event.key in offsets) {
      event.preventDefault()
      const next = Math.max(0, Math.min(cells.length - 1, cell + offsets[event.key]))
      select(next); buttons.current[next]?.focus()
    } else if ((/^[0-9]$/.test(event.key) && Number(event.key) <= size) || ['Backspace', 'Delete'].includes(event.key)) {
      event.preventDefault()
      enter(Number(event.key) || 0)
    }
  }
  return <div className="board" data-size={size} aria-label={t("Sudoku board")}>
    {cells.map(cell => {
      const value = entries[cell], mask = notes?.[cell] ?? 0
      const matching = Boolean(value && value === highlightedDigit)
      // A held digit also marks every matching cell, givens included.
      const heldMatch = Boolean(matching && value === heldDigit && selected !== cell)
      const hinted = cell === hintCell || hintCells?.has(cell)
      const pulseDelay = completionWave?.delays.get(cell)
      const classes = cellClasses(cell, selected, Boolean(givens?.[cell]), size, related, errors?.has(cell), diagonal)
      return <button key={cell} type="button" className={classes + (matching ? ' matching' : '') + (heldMatch ? ' locked-match' : '') + (hinted ? ' hinted' : '')} ref={element => { buttons.current[cell] = element }}
        tabIndex={selected === cell ? 0 : -1} aria-pressed={selected === cell} disabled={disabled}
        aria-label={[t('Row {row}, column {column}, {value}', { row: row(cell) + 1, column: column(cell) + 1, value: value || t('empty') }),
          givens?.[cell] && t('given'), diagonal && onDiagonal(cell) && t('diagonal cell'), hinted && t('hint target')].filter(Boolean).join(', ')}
        onFocus={() => select(cell)} onClick={() => activate(cell)} onKeyDown={event => key(event, cell)}>
        {value || (mask ? <span className="cell-notes">{Array.from({ length: size }, (_, i) => {
          const digit = i + 1
          const present = Boolean(mask & bit(digit))
          return <span key={digit} className={present && digit === highlightedDigit ? 'note-match' : undefined}>
            {present ? digit : ''}
          </span>
        })}</span> : '')}
        {completionWave && pulseDelay !== undefined && <span key={completionWave.id} aria-hidden="true"
          className="sudoku-completion-pulse" data-solved={completionWave.solved}
          style={{ animationDelay: `${pulseDelay}ms`, animationDuration: `${sudokuPulseDurationMs}ms` }}/>}
      </button>
    })}
  </div>
}
