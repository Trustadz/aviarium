import { useRef, useState } from 'react'
import { RotateCcw, Undo2 } from 'lucide-react'
import {
  zipCellCount, zipNextCheckpoint, zipStep, type ZipContent, type ZipStepIssue,
} from '../src/rules.js'
import type { RuntimeTranslate } from './helpers.js'
import { ZipBoard } from './ZipBoard.js'

const practice: ZipContent = {
  width: 5,
  height: 5,
  checkpoints: [0, 4, 20, 24],
  walls: ['2-7'],
}

const correction: ZipContent = { width: 4, height: 3, checkpoints: [0, 2, 8, 11], walls: [] }
const practiceStart = [practice.checkpoints[0]!]
const correctionStart = [0, 1, 2, 6, 5]

export function ZipExample({ translate }: { translate: RuntimeTranslate }) { return <ZipPractice translate={translate}/> }
export function ZipCorrectionExample({ translate }: { translate: RuntimeTranslate }) { return <ZipPractice translate={translate} correct/> }

function ZipPractice({ correct = false, translate: t }: { correct?: boolean; translate: RuntimeTranslate }) {
  const content = correct ? correction : practice
  const startPath = correct ? correctionStart : practiceStart
  const [path, setPath] = useState<number[]>(startPath)
  const pathRef = useRef<number[]>(startPath)
  const [feedback, setFeedback] = useState('')
  const [done, setDone] = useState(false)

  function apply(nextPath: number[]) {
    pathRef.current = nextPath
    setPath(nextPath)
  }

  function messageFor(issue: ZipStepIssue) {
    switch (issue) {
      case 'zip_move_start': return t('Start on 1.')
      case 'zip_move_wall': return t('A wall blocks that move. Try another direction.')
      case 'zip_move_checkpoint': return t('Visit {number} next.', { number: zipNextCheckpoint(content, pathRef.current) })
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
    const result = zipStep(content, pathRef.current, cell)
    if (result.issue) { setFeedback(messageFor(result.issue)); return }
    if (result.path.length === pathRef.current.length && !result.truncated) return
    apply(result.path)
    if (result.completed) {
      setDone(true)
      setFeedback(t('You filled every square and finished on the last number.'))
    } else if (result.truncated) {
      setFeedback(t('Stepped back to {count} squares.', { count: result.path.length }))
    } else {
      const nextAfter = zipNextCheckpoint(content, result.path)
      setFeedback(t('{filled} of {total} squares filled. Next checkpoint {number}.', {
        filled: result.path.length, total: zipCellCount(content), number: nextAfter,
      }))
    }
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
    setFeedback('')
  }

  return <>
    <p>{t(correct ? 'Try dragging the tip back one square. Then tap 2 to rewind to it.'
      : 'Try filling this board. Go through 2 and 3 before you finish on 4.')}</p>
    <ZipBoard content={content} path={path} onCell={step} onDragCell={dragCell} onTapCell={tapCell}
      onUndo={undo} onReset={reset} label={t(correct ? 'Zip practice board for correcting the line' : 'Zip practice board')}
      className="guide-zip" disabled={done} translate={t}/>
    <div className="guide-buttons" role="group" aria-label={t('Practice controls')}>
      <button type="button" className="cds-button" onClick={undo} disabled={path.length <= 1 || done}><Undo2 size={17} aria-hidden="true"/> {t('Undo')}</button>
      <button type="button" className="cds-button cds-button--quiet" onClick={reset}><RotateCcw size={17} aria-hidden="true"/> {t('Reset example')}</button>
    </div>
    <p className="guide-feedback" role="status">{feedback || t(correct ? 'The line is already drawn past 2.' : 'The line starts on 1.')}</p>
    {correct && <p className="muted">{t('Use the arrow keys to move, Backspace or Delete to undo, and R to reset.')}</p>}
  </>
}

export const guideDemoContent = {
  board: ZipExample,
  correction: ZipCorrectionExample,
}
