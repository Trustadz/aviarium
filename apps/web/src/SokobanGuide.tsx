import { useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, Undo2 } from 'lucide-react'
import {
  parseSokobanContent, sokobanBoard, sokobanDirections, sokobanInitialState, sokobanIsSolved, sokobanMove,
  sokobanReplay, sokobanStep, sokobanTrackBoxes, type SokobanContent, type SokobanDirection,
} from '../../../packages/game-sokoban/src/board.js'
import { useT } from './i18n.js'
import { SokobanBoard } from './SokobanBoard.js'

const pushContent: SokobanContent = {
  width: 6, height: 5,
  rows: [
    '######',
    '# *  #',
    '# @$.#',
    '#    #',
    '######',
  ],
}

const blockedContent: SokobanContent = {
  width: 6, height: 5,
  rows: [
    '######',
    '# *  #',
    '# @$##',
    '# .  #',
    '######',
  ],
}

const undoContent: SokobanContent = {
  width: 6, height: 5,
  rows: [
    '######',
    '# *  #',
    '# @$ #',
    '#  . #',
    '######',
  ],
}

type Mode = 'push' | 'blocked' | 'undo'

export function SokobanPushExample() { return <SokobanPractice mode="push"/> }
export function SokobanBlockedExample() { return <SokobanPractice mode="blocked"/> }
export function SokobanUndoExample() { return <SokobanPractice mode="undo"/> }

function SokobanPractice({ mode }: { mode: Mode }) {
  const t = useT()
  const content = mode === 'push' ? pushContent : mode === 'blocked' ? blockedContent : undoContent
  const board = sokobanBoard(parseSokobanContent(content))
  const [history, setHistory] = useState<SokobanDirection[]>([])
  const historyRef = useRef<SokobanDirection[]>([])
  const boardRef = useRef<HTMLDivElement>(null)
  const [feedback, setFeedback] = useState('')
  const [done, setDone] = useState(false)
  const [facing, setFacing] = useState<'left' | 'right'>('right')
  const state = history.length ? sokobanReplay(board, history).state : sokobanInitialState(board)
  const boxSprites = sokobanTrackBoxes(board, history)

  function apply(next: SokobanDirection[]) {
    historyRef.current = next
    setHistory(next)
  }

  function move(direction: SokobanDirection) {
    if (done) return
    const moved = sokobanMove(board, state, direction)
    if (!moved) {
      const next = sokobanStep(state.player, direction, content.width, content.height)
      const boxAhead = next !== undefined && state.boxes.includes(next)
      setFeedback(boxAhead && mode === 'blocked'
        ? t('The hedge stops the box. Walk around it and try another direction.')
        : t('No room behind the box.'))
      boardRef.current?.focus()
      return
    }
    if (direction === 'left') setFacing('left')
    else if (direction === 'right') setFacing('right')
    const next = [...historyRef.current, direction]
    apply(next)
    const solved = sokobanIsSolved(board, moved.state)
    setDone(solved)
    if (mode === 'push') {
      setFeedback(solved ? t('The box is on the target. A push needs a free square beyond the box.')
        : t('Good push. Keep going.'))
    } else if (mode === 'blocked') {
      setFeedback(t('The hedge stops the box. Walk around it and try another direction.'))
    } else {
      setFeedback(solved ? t('The box is on the target. A push needs a free square beyond the box.')
        : t('Now press Undo. The box and the player return to where they were.'))
    }
    boardRef.current?.focus()
  }

  function undo() {
    const current = historyRef.current
    if (!current.length) return
    const undone = current[current.length - 1]
    const next = current.slice(0, -1)
    if (undone === 'left') setFacing('right')
    else if (undone === 'right') setFacing('left')
    apply(next)
    setDone(false)
    setFeedback(mode === 'undo' ? t('Undo puts the box back and steps the player back.') : t('Stepped back one move.'))
    boardRef.current?.focus()
  }

  function reset() {
    apply([])
    setDone(false)
    setFacing('right')
    setFeedback('')
    boardRef.current?.focus()
  }

  const prompt = mode === 'push' ? t('Push the box right.')
    : mode === 'blocked' ? t('Push the box to the right. The hedge does not move, so neither does the box or the player.')
      : t('Push the box to the right, then press Undo. The box and the player return to where they were.')

  return <>
    <p>{prompt}</p>
    <SokobanBoard boardRef={boardRef} content={content} state={state} onMove={move} onUndo={undo} onReset={reset}
      label={t(mode === 'blocked' ? 'Sokoban practice board for a blocked push'
        : mode === 'undo' ? 'Sokoban practice board for undo' : 'Sokoban practice board')}
      className="guide-sokoban" disabled={done} boxSprites={boxSprites} facing={facing}/>
    <div className="guide-buttons sokoban-guide-buttons" role="group" aria-label={t('Practice controls')}>
      {sokobanDirections.map(direction => <button type="button" key={direction}
        aria-label={t(direction === 'up' ? 'Move up' : direction === 'down' ? 'Move down'
          : direction === 'left' ? 'Move left' : 'Move right')}
        onClick={() => move(direction)} disabled={done}>
        {direction === 'up' ? <ArrowUp size={18} aria-hidden="true"/>
          : direction === 'down' ? <ArrowDown size={18} aria-hidden="true"/>
            : direction === 'left' ? <ArrowLeft size={18} aria-hidden="true"/>
              : <ArrowRight size={18} aria-hidden="true"/>}
      </button>)}
      <button type="button" onClick={undo} disabled={!history.length || done}>
        <Undo2 size={17} aria-hidden="true"/> {t('Undo')}
      </button>
      <button type="button" onClick={reset}>
        <RotateCcw size={17} aria-hidden="true"/> {t('Reset example')}
      </button>
    </div>
    <p className="guide-feedback" role="status">{feedback || (mode === 'undo'
      ? t('The box has not moved yet.') : t('The player is beside the box.'))}</p>
    <p className="muted">{t('Use the arrow keys to move, Backspace or Delete to undo, and R to reset.')}</p>
  </>
}
