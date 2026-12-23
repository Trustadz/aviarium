import { useEffect, useRef, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { box, cells, column, row } from '../src/rules.js'
import type { GridTranslate } from './Grid.js'

const digits = [1, 2, 3, 4, 5, 6, 7, 8, 9]
const solution = cells.map(cell => (row(cell) * 3 + Math.floor(row(cell) / 3) + column(cell)) % 9 + 1)
const anchor = 40
const groupIndex = { Row: row, Column: column, Box: box }
const groups = ['Row', 'Column', 'Box'] as const
const targets = [12, 32]
// Leave another 7 missing so the held digit can still be released by hand.
const extraGap = 79
const givens = solution.map((digit, cell) => {
  const gap = digit !== 7 && (cell + row(cell)) % 3 === 1
  return gap || cell === extraGap || targets.includes(cell) ? 0 : digit
})

function boxEdges(cell: number) {
  return [column(cell) % 3 === 2 && column(cell) < 8 && 'box-end',
    row(cell) % 3 === 2 && row(cell) < 8 && 'box-bottom'].filter(Boolean).join(' ')
}

export function SudokuGroups({ translate: t }: { translate: GridTranslate }) {
  const [group, setGroup] = useState<(typeof groups)[number]>('Row')
  const index = groupIndex[group]
  return <>
    <div className="guide-sudoku" aria-hidden="true">
      {cells.map(cell => <span key={cell} className={boxEdges(cell)} data-group={index(cell) === index(anchor)}>
        {givens[cell] || ''}
      </span>)}
    </div>
    <div className="guide-buttons" role="group" aria-label={t('Highlight a Sudoku group')}>
      {groups.map(option => <button type="button" className="cds-button" key={option} aria-pressed={group === option}
        onClick={() => setGroup(option)}>{t(option)}</button>)}
    </div>
  </>
}

export function SudokuFirstMove({ translate: t }: { translate: GridTranslate }) {
  const [guess, setGuess] = useState<number>()
  const solved = guess === 7
  return <>
    <div className="guide-sudoku-row" aria-label={t(solved ? 'Row complete: 1 2 3 4 5 6 7 8 9' : 'Row: 1 2 3 4 5 6, empty, 8 9')} role="img">
      {digits.map(digit => <span key={digit} data-group={digit === 7}>{digit === 7 && !solved ? '·' : digit}</span>)}
    </div>
    <div className="guide-buttons guide-number-buttons" role="group" aria-label={t('Choose the missing number')}>
      {digits.map(digit => <button type="button" className="cds-button cds-button--primary" key={digit} aria-pressed={guess === digit}
        onClick={() => setGuess(digit)}>{digit}</button>)}
    </div>
    <p className="guide-feedback" role="status">{guess === undefined ? t('Choose the missing number.')
      : solved ? t('Exactly. The row now has each digit from 1 to 9.')
        : t('{digit} is already in this row. Try another number.', { digit: guess })}</p>
    <button type="button" className="cds-button cds-button--quiet" onClick={() => setGuess(undefined)}>
      <RotateCcw size={16} aria-hidden="true"/> {t('Reset example')}
    </button>
  </>
}

export function SudokuHeldDigit({ translate: t }: { translate: GridTranslate }) {
  const [held, setHeld] = useState(false)
  const [filled, setFilled] = useState<number[]>([])
  const [message, setMessage] = useState<'locked' | 'unlocked' | 'first' | 'done' | 'holdFirst'>()
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const gesture = useRef<{ x: number; y: number; skipClick: boolean } | null>(null)
  const clearPress = () => clearTimeout(timer.current)
  useEffect(() => () => clearTimeout(timer.current), [])

  function lock() {
    setHeld(true)
    setMessage('locked')
  }

  const feedback = {
    locked: '7 is held. Matching numbers are highlighted.',
    unlocked: '7 is released.',
    first: '7 is still held. Tap the other outlined square.',
    done: 'Both squares are filled. Tap 7 to release it.',
    holdFirst: 'Press and hold 7 before choosing a square.',
  } as const

  return <>
    <div className="guide-sudoku" role="group" aria-label={t('Hold a number practice board')}>
      {cells.map(cell => {
        const value = givens[cell] || (filled.includes(cell) ? 7 : 0)
        const classes = boxEdges(cell)
        const matched = held && value === 7
        if (!targets.includes(cell)) return <span key={cell} className={classes}
          data-match={matched} aria-hidden="true">{value || ''}</span>
        return <button type="button" key={cell} className={classes} data-match={matched}
          aria-label={t('Row {row}, column {column}, {value}', { row: row(cell) + 1, column: column(cell) + 1, value: value || t('empty') })}
          onClick={() => {
            if (!held) setMessage('holdFirst')
            else if (!value) {
              setFilled([...filled, cell])
              setMessage(filled.length ? 'done' : 'first')
            }
          }}>{value || '·'}</button>
      })}
    </div>
    <div className="guide-buttons">
      <button type="button" className="cds-button guide-hold" aria-pressed={held}
        aria-describedby="guide-hold-instructions" onContextMenu={event => event.preventDefault()}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return
          const press = { x: event.clientX, y: event.clientY, skipClick: false }
          gesture.current = press
          clearPress()
          if (!held) timer.current = setTimeout(() => { press.skipClick = true; lock() }, 450)
        }}
        onPointerMove={event => {
          const press = gesture.current
          if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > 12) {
            press.skipClick = true
            clearPress()
          }
        }}
        onPointerUp={clearPress} onPointerCancel={clearPress} onPointerLeave={clearPress}
        onClick={event => {
          clearPress()
          const skipClick = event.detail > 0 && gesture.current?.skipClick
          gesture.current = null
          if (skipClick) return
          if (held) {
            setHeld(false)
            setMessage('unlocked')
          } else if (event.detail === 0) lock()
          else setMessage('holdFirst')
        }}>7</button>
      <button type="button" className="cds-button cds-button--quiet" onClick={() => {
        clearPress()
        setHeld(false)
        setFilled([])
        setMessage(undefined)
      }}><RotateCcw size={16} aria-hidden="true"/> {t('Reset example')}</button>
    </div>
    <p id="guide-hold-instructions">{t('Press and hold 7, or focus it and press Enter.')}</p>
    <p className="guide-feedback" role="status">{message ? t(feedback[message]) : ''}</p>
  </>
}

export const guideDemoContent = {
  groups: SudokuGroups,
  'first-move': SudokuFirstMove,
  'held-digit': SudokuHeldDigit,
}
