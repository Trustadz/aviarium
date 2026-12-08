import { useRef, useState } from 'react'
import { RotateCcw, Undo2 } from 'lucide-react'
import {
  zipCellCount, zipNextCheckpoint, zipPlayableSet, zipStep, type ZipContent, type ZipStepIssue,
} from '../../../packages/game-zip/src/rules.js'
import { useT } from './i18n.js'
import { ZipBoard } from './ZipBoard.js'

const practice: ZipContent = {
  width: 5,
  height: 5,
  checkpoints: [0, 4, 20, 24],
  walls: ['2-7'],
}

const startPath = [practice.checkpoints[0]!]

export function ZipExample() {
  const t = useT()
  const playable = zipPlayableSet(practice)
  const [path, setPath] = useState<number[]>(startPath)
  const pathRef = useRef<number[]>(startPath)
  const [feedback, setFeedback] = useState(t('Start on 1 and follow the line to the last number.'))
  const [done, setDone] = useState(false)
  const next = zipNextCheckpoint(practice, path)

  function apply(nextPath: number[]) {
    pathRef.current = nextPath
    setPath(nextPath)
  }

  function messageFor(issue: ZipStepIssue) {
    switch (issue) {
      case 'zip_move_start': return t('Start on 1.')
      case 'zip_move_wall': return t('A wall blocks that move. Try another direction.')
      case 'zip_move_checkpoint': return t('Visit {number} next.', { number: zipNextCheckpoint(practice, pathRef.current) })
      case 'zip_move_finish': return t('Save the last number for the final square.')
      default: return t('Stay on squares that share a side.')
    }
  }

  function dragCell(cell: number) {
    if (done) return
    const current = pathRef.current
    const existing = current.indexOf(cell)
    if (existing >= 0) {
      if (existing === current.length - 2) step(cell)
      return
    }
    step(cell)
  }

  function tapCell(cell: number) {
    if (done) return
    if (pathRef.current.includes(cell)) step(cell)
  }

  function step(cell: number) {
    if (done) return
    const result = zipStep(practice, pathRef.current, cell)
    if (result.issue) { setFeedback(messageFor(result.issue)); return }
    if (result.path.length === pathRef.current.length && !result.truncated) return
    apply(result.path)
    if (result.completed) {
      setDone(true)
      setFeedback(t('You filled every square and finished on the last number.'))
    } else if (result.truncated) {
      setFeedback(t('Stepped back to {count} squares.', { count: result.path.length }))
    } else {
      const nextAfter = zipNextCheckpoint(practice, result.path)
      setFeedback(t('{filled} of {total} squares filled. Next checkpoint {number}.', {
        filled: result.path.length, total: zipCellCount(practice), number: nextAfter,
      }))
    }
  }

  function direction(direction: 'up' | 'down' | 'left' | 'right') {
    if (done) return
    const current = pathRef.current
    const head = current[current.length - 1]
    if (head === undefined) return
    const row = Math.floor(head / practice.width)
    const column = head % practice.width
    const target = direction === 'up' ? (row > 0 ? head - practice.width : undefined)
      : direction === 'down' ? (row + 1 < practice.height ? head + practice.width : undefined)
        : direction === 'left' ? (column > 0 ? head - 1 : undefined)
          : (column + 1 < practice.width ? head + 1 : undefined)
    if (target !== undefined && playable.has(target)) step(target)
  }

  function undo() {
    const current = pathRef.current
    if (done || current.length <= 1) return
    apply(current.slice(0, -1))
    setFeedback(t('Stepped back to {count} squares.', { count: current.length - 1 }))
  }

  function reset() {
    apply(startPath)
    setDone(false)
    setFeedback(t('Start on 1 and follow the line to the last number.'))
  }

  return <>
    <p>{t('Start on 1. Tap or drag through connecting squares. The line must pass 2 and 3 before it can finish on 4.')}</p>
    <ZipBoard content={practice} path={path} onCell={step} onDragCell={dragCell} onTapCell={tapCell}
      onDirection={direction} onUndo={undo} onReset={reset} label={t('Zip practice board')}
      className="guide-zip" disabled={done}/>
    <div className="guide-buttons" role="group" aria-label={t('Practice controls')}>
      <button type="button" onClick={undo} disabled={path.length <= 1 || done}><Undo2 size={17} aria-hidden="true"/> {t('Undo')}</button>
      <button type="button" onClick={reset}><RotateCcw size={17} aria-hidden="true"/> {t('Reset example')}</button>
    </div>
    <p className="guide-feedback" role="status">{feedback}</p>
    <p className="muted">{t('Use the arrow keys to extend the line, Backspace to step back, or R to reset.')}</p>
  </>
}
