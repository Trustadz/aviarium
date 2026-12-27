import { useState, type KeyboardEvent } from 'react'
import { Flag, RotateCcw } from 'lucide-react'
import { applyMinesweeperMove, initialMinesweeperState, minesweeperTerminal } from '../src/rules.js'
import type { MinesweeperContent } from '../src/types.js'
import { MinesweeperBoard } from './MinesweeperBoard.js'
import type { RuntimeTranslate } from './helpers.js'

const content: MinesweeperContent = {
  width: 6, height: 6, mineCount: 6, mines: [0, 3, 27, 30, 32, 35],
}

export function MinesweeperExample({ translate: t }: { translate: RuntimeTranslate }) {
  const [state, setState] = useState(initialMinesweeperState())
  const [cursor, setCursor] = useState(0)
  const [flagMode, setFlagMode] = useState(false)
  const [feedback, setFeedback] = useState('')
  const terminal = minesweeperTerminal(state)

  function move(kind: 'reveal' | 'flag' | 'chord', cell: number) {
    if (terminal) return
    try {
      const next = applyMinesweeperMove(content, 'guide', 1, 'easy', state, { kind, cell })
      setState(next)
      if (next.won) setFeedback(t('All safe squares cleared. The birds are safe!'))
      else if (next.exploded !== null) setFeedback(t('Mine hit! Reset the example and try a different square.'))
      else if (kind === 'flag') setFeedback(t('Flag toggled. A revealed number with all its mines flagged can open its neighbours.'))
      else setFeedback(t('The number counts the mines in the eight neighbouring squares.'))
    } catch {
      setFeedback(t('That square is already open or flagged.'))
    }
  }

  function primary(cell: number) {
    if (state.revealed.has(cell)) move('chord', cell)
    else move(flagMode ? 'flag' : 'reveal', cell)
  }

  function secondary(cell: number) {
    if (state.revealed.has(cell)) move('chord', cell)
    else move('flag', cell)
  }

  function key(event: KeyboardEvent<HTMLDivElement>, cell: number) {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const column = cell % content.width
    const row = Math.floor(cell / content.width)
    let next: number | undefined
    if (event.key === 'ArrowLeft') next = row * content.width + Math.max(0, column - 1)
    else if (event.key === 'ArrowRight') next = row * content.width + Math.min(content.width - 1, column + 1)
    else if (event.key === 'ArrowUp') next = Math.max(0, row - 1) * content.width + column
    else if (event.key === 'ArrowDown') next = Math.min(content.height - 1, row + 1) * content.width + column
    else if (event.key === ' ' || event.key === 'Enter') { event.preventDefault(); primary(cell); return }
    else if (event.key === 'f' || event.key === 'F') { event.preventDefault(); secondary(cell); return }
    else if (event.key === 'c' || event.key === 'C') { event.preventDefault(); move('chord', cell); return }
    if (next !== undefined) { event.preventDefault(); setCursor(next) }
  }

  function resetExample() {
    setState(initialMinesweeperState())
    setCursor(0)
    setFlagMode(false)
    setFeedback('')
  }

  return <>
    <p>{t('Tap a square to open it. Start with the middle: the first square is always safe.')}</p>
    <MinesweeperBoard content={content} view={state} cursor={cursor} cellSize={34}
      label={t('Minesweeper practice board')} flagMode={flagMode} disabled={terminal}
      translate={t} onPrimary={primary} onSecondary={secondary} onCursor={setCursor} onKeyDown={key}/>
    <div className="guide-buttons" role="group" aria-label={t('Minesweeper controls')}>
      <button type="button" className="cds-button" aria-pressed={flagMode} onClick={() => setFlagMode(value => !value)}>
        <Flag size={16} aria-hidden="true"/> {t('Flag mode')}
      </button>
    </div>
    <p className="guide-feedback" role="status">{feedback}</p>
    <button type="button" className="cds-button cds-button--quiet" onClick={resetExample}>
      <RotateCcw size={16} aria-hidden="true"/> {t('Reset example')}
    </button>
  </>
}

export const guideDemoContent = {
  example: MinesweeperExample,
}
