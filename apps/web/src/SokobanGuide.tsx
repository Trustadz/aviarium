import { useEffect, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, Undo2 } from 'lucide-react'
import {
  parseSokobanContent, sokobanBoard, sokobanDirections, sokobanInitialState, sokobanIsSolved, sokobanMove,
  sokobanReplay, sokobanStep, sokobanTrackBoxes, type SokobanContent, type SokobanDirection,
} from '../../../packages/game-sokoban/src/board.js'
import { sokobanMotionDuration, type SokobanMotion } from './SokobanArt.js'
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
  const [facing, setFacing] = useState<SokobanDirection>('right')
  const [motion, setMotion] = useState<SokobanMotion>()
  const motionTimer = useRef<number | undefined>(undefined)
  const state = history.length ? sokobanReplay(board, history).state : sokobanInitialState(board)
  const boxSprites = sokobanTrackBoxes(board, history)

  useEffect(() => () => {
    if (motionTimer.current !== undefined) window.clearTimeout(motionTimer.current)
  }, [])

  function playMotion(next: SokobanMotion) {
    if (motionTimer.current !== undefined) window.clearTimeout(motionTimer.current)
    setFacing(next.direction)
    setMotion(next)
    motionTimer.current = window.setTimeout(() => setMotion(undefined), sokobanMotionDuration(next))
  }

  function apply(next: SokobanDirection[]) {
    historyRef.current = next
    setHistory(next)
  }

  function move(direction: SokobanDirection) {
    if (done) return
    const moved = sokobanMove(board, state, direction)
    if (!moved) {
      playMotion({ direction, step: historyRef.current.length + 1, blocked: true })
      const next = sokobanStep(state.player, direction, content.width, content.height)
      const eggAhead = next !== undefined && state.boxes.includes(next)
      setFeedback(eggAhead && mode === 'blocked'
        ? t('The hedge stops the egg. Walk around it and try another direction.')
        : t('No room behind the egg.'))
      boardRef.current?.focus()
      return
    }
    const ahead = sokobanStep(state.player, direction, content.width, content.height)
    const beyond = ahead === undefined ? undefined : sokobanStep(ahead, direction, content.width, content.height)
    const next = [...historyRef.current, direction]
    playMotion({ direction, step: next.length, pushedTo: moved.pushed ? beyond : undefined })
    apply(next)
    const solved = sokobanIsSolved(board, moved.state)
    setDone(solved)
    if (mode === 'push') {
      setFeedback(solved ? t('The egg is in its nest. A push needs a free square beyond the egg.')
        : t('Good push. Keep going.'))
    } else if (mode === 'blocked') {
      setFeedback(t('The hedge stops the egg. Walk around it and try another direction.'))
    } else {
      setFeedback(solved ? t('The egg is in its nest. A push needs a free square beyond the egg.')
        : t('Now press Undo. The egg and the player return to where they were.'))
    }
    boardRef.current?.focus()
  }

  function undo() {
    const current = historyRef.current
    if (!current.length) return
    const undone = current[current.length - 1]
    const next = current.slice(0, -1)
    const previous = sokobanReplay(board, next).state
    const ahead = sokobanStep(previous.player, undone, content.width, content.height)
    playMotion({ direction: undone, step: current.length, reverse: true,
      pushedTo: ahead !== undefined && previous.boxes.includes(ahead) ? ahead : undefined })
    apply(next)
    setDone(false)
    setFeedback(mode === 'undo' ? t('Undo puts the egg back and steps the player back.') : t('Stepped back one move.'))
    boardRef.current?.focus()
  }

  function reset() {
    if (motionTimer.current !== undefined) window.clearTimeout(motionTimer.current)
    setMotion(undefined)
    apply([])
    setDone(false)
    setFacing('right')
    setFeedback('')
    boardRef.current?.focus()
  }

  const prompt = mode === 'push' ? t('Push the egg right into its nest.')
    : mode === 'blocked' ? t('Try pushing right with a hedge in the way.')
      : t('Push right, then undo the move.')

  return <>
    <SokobanBoard boardRef={boardRef} content={content} state={state} onMove={move} onUndo={undo} onReset={reset}
      label={t(mode === 'blocked' ? 'Sokoban practice board for a blocked push'
        : mode === 'undo' ? 'Sokoban practice board for undo' : 'Sokoban practice board')}
      className="guide-sokoban" disabled={done} boxSprites={boxSprites} facing={facing} motion={motion}/>
    <div className="guide-buttons sokoban-guide-buttons" role="group" aria-label={t('Practice controls')}>
      {(['up', 'left', 'down', 'right'] as const).map(direction => <button type="button" key={direction}
        aria-label={t(direction === 'up' ? 'Move up' : direction === 'down' ? 'Move down'
          : direction === 'left' ? 'Move left' : 'Move right')}
        onClick={() => move(direction)} disabled={done}>
        {direction === 'up' ? <ArrowUp size={18} aria-hidden="true"/>
          : direction === 'down' ? <ArrowDown size={18} aria-hidden="true"/>
            : direction === 'left' ? <ArrowLeft size={18} aria-hidden="true"/>
              : <ArrowRight size={18} aria-hidden="true"/>}
      </button>)}
      <button type="button" onClick={undo} disabled={!history.length || done}>
        <Undo2 size={17} aria-hidden="true"/> {t('Undo move')}
      </button>
      <button type="button" onClick={reset}>
        <RotateCcw size={17} aria-hidden="true"/> {t('Reset')}
      </button>
    </div>
    <p className="guide-feedback visually-hidden" role="status">{feedback || (mode === 'undo'
      ? t('The egg has not moved yet.') : t('The player is beside the egg.'))}</p>
  </>
}
