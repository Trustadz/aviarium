import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, Trophy, Undo2 } from 'lucide-react'
import {
  parseSokobanContent, sokobanBoard, sokobanBoxesOnTargets, sokobanDirections, sokobanIsSolved,
  sokobanMove, sokobanReplay, sokobanStep, sokobanTiers, sokobanTrackBoxes, type SokobanBoxSprite,
  type SokobanDirection, type SokobanTier,
} from '../../../packages/game-sokoban/src/board.js'
import {
  quickSokoban, type SokobanLevel, type SokobanSave,
} from '../../../packages/game-sokoban/src/contracts.js'
import { errorMessage } from './api.js'
import { CelebrationOverlay, type CelebrationAction } from './CelebrationOverlay.js'
import type { GamePlayerProps } from './game-web.js'
import { knownMessage, useT } from './i18n.js'
import type { Message } from './messages.js'
import { displayTime } from './SudokuMenu.js'
import { randomId } from './random.js'
import { SokobanBoard, swipeDirection } from './SokobanBoard.js'
import { SOKOBAN_MOTION_MS, type SokobanMotion } from './SokobanArt.js'

interface SokobanResult {
  elapsedMs: number
  moves: number
  pushes: number
  undos: number
}

interface GestureStart {
  id: number
  x: number
  y: number
  onBoard: boolean
}

const oppositeDirection: Record<SokobanDirection, SokobanDirection> = {
  up: 'down', down: 'up', left: 'right', right: 'left',
}

function replayState(board: ReturnType<typeof sokobanBoard>, history: readonly SokobanDirection[]) {
  try { return sokobanReplay(board, history) } catch {
    return { state: { player: board.player, boxes: board.boxes }, moves: 0, pushes: 0, solved: false }
  }
}

export default function Sokoban({ session, level, persist, leave, finish, launch, leaderboard, bestMs,
  challenge, standingsPanel, replay, reader, sync, seedShare }: GamePlayerProps) {
  const t = useT()
  const content = useMemo(() => parseSokobanContent((level as SokobanLevel).content), [level])
  const board = useMemo(() => sokobanBoard(content), [content])
  const [save, setSave] = useState<SokobanSave>(() => session.data as SokobanSave)
  const [clockMs, setClockMs] = useState(save.elapsedMs)
  const [problem, setProblem] = useState('')
  const [facing, setFacing] = useState<SokobanDirection>(() =>
    save.history.length ? save.history[save.history.length - 1] : 'right')
  const [motion, setMotion] = useState<SokobanMotion>()
  const [result, setResult] = useState<SokobanResult>()
  const [resultPending, setResultPending] = useState(false)
  const boardRef = useRef<HTMLDivElement>(null)
  const saveRef = useRef(save)
  const persistRef = useRef(persist)
  persistRef.current = persist
  const started = useRef(Date.now())
  const writeVersion = useRef(0)
  const gesture = useRef<GestureStart | undefined>(undefined)
  const suppressClickUntil = useRef(0)
  const moveRef = useRef<(direction: SokobanDirection) => void>(() => undefined)
  const motionSeq = useRef(0)
  const motionTimer = useRef<number | undefined>(undefined)
  const resultTimer = useRef<number | undefined>(undefined)
  saveRef.current = save

  const info = replayState(board, save.history)
  const homes = sokobanBoxesOnTargets(board, info.state)
  const targets = board.targets.size
  const boxSprites = useMemo<SokobanBoxSprite[]>(() => {
    try { return sokobanTrackBoxes(board, save.history) } catch {
      return board.boxes.map((cell, id) => ({ id, cell }))
    }
  }, [board, save.history])
  const difficulty = sokobanTiers.includes((level as SokobanLevel).difficulty as SokobanTier)
    ? (level as SokobanLevel).difficulty as SokobanTier : 'Easy'
  const complete = save.completed
  const canPlayAgain = Boolean(launch) && !challenge && !replay

  function takeElapsed() {
    const now = Date.now()
    const elapsed = Math.min(365 * 86_400_000, saveRef.current.elapsedMs + Math.max(0, now - started.current))
    started.current = now
    return elapsed
  }

  function commit(nextSave: SokobanSave) {
    saveRef.current = nextSave
    setSave(nextSave)
    setClockMs(nextSave.elapsedMs)
    const version = ++writeVersion.current
    return persistRef.current(nextSave).then(
      () => { if (version === writeVersion.current) setProblem('') },
      error => { if (version === writeVersion.current) setProblem(errorMessage(error)) },
    )
  }

  function checkpoint() {
    if (saveRef.current.completed) return Promise.resolve()
    return commit({ ...saveRef.current, elapsedMs: takeElapsed() })
  }

  function playMotion(direction: SokobanDirection, pushedTo?: number) {
    if (motionTimer.current !== undefined) window.clearTimeout(motionTimer.current)
    motionSeq.current += 1
    const id = motionSeq.current
    setFacing(direction)
    setMotion({ direction, id, pushedTo })
    motionTimer.current = window.setTimeout(() => setMotion(undefined), SOKOBAN_MOTION_MS)
  }

  useEffect(() => {
    const up = (event: PointerEvent) => {
      const start = gesture.current
      if (!start || start.id !== event.pointerId) return
      gesture.current = undefined
      if (start.onBoard || saveRef.current.completed) return
      const dx = event.clientX - start.x
      const dy = event.clientY - start.y
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 12) return
      suppressClickUntil.current = performance.now() + 350
      moveRef.current(swipeDirection(dx, dy))
    }
    const cancel = (event: PointerEvent) => {
      if (gesture.current?.id === event.pointerId) gesture.current = undefined
    }
    const clear = () => { gesture.current = undefined }
    const click = (event: MouseEvent) => {
      if (performance.now() >= suppressClickUntil.current) return
      event.preventDefault()
      event.stopPropagation()
    }
    document.addEventListener('pointerup', up, true)
    document.addEventListener('pointercancel', cancel, true)
    window.addEventListener('blur', clear)
    document.addEventListener('click', click, true)
    return () => {
      document.removeEventListener('pointerup', up, true)
      document.removeEventListener('pointercancel', cancel, true)
      window.removeEventListener('blur', clear)
      document.removeEventListener('click', click, true)
    }
  }, [])

  useEffect(() => {
    boardRef.current?.focus()
    return () => {
      if (motionTimer.current !== undefined) window.clearTimeout(motionTimer.current)
      if (resultTimer.current !== undefined) window.clearTimeout(resultTimer.current)
    }
  }, [])

  useEffect(() => {
    if (save.completed) return
    const timer = window.setInterval(checkpoint, 5000)
    const visibility = () => {
      if (document.hidden) checkpoint()
      else started.current = Date.now()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', visibility)
    }
    // checkpoint reads refs; the effect only follows completion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save.completed])

  useEffect(() => {
    if (save.completed) { setClockMs(save.elapsedMs); return }
    const tick = () => setClockMs(Math.min(365 * 86_400_000,
      saveRef.current.elapsedMs + Math.max(0, Date.now() - started.current)))
    tick()
    const timer = window.setInterval(tick, 500)
    return () => window.clearInterval(timer)
  }, [save.completed, save.elapsedMs])

  function move(direction: SokobanDirection) {
    const current = saveRef.current
    if (current.completed) return
    const snapshot = replayState(board, current.history)
    const moved = sokobanMove(board, snapshot.state, direction)
    if (!moved) return
    const ahead = sokobanStep(snapshot.state.player, direction, content.width, content.height)
    const beyond = ahead === undefined ? undefined : sokobanStep(ahead, direction, content.width, content.height)
    playMotion(direction, moved.pushed ? beyond : undefined)
    const history = [...current.history, direction]
    const solved = sokobanIsSolved(board, moved.state)
    const elapsedMs = takeElapsed()
    const next: SokobanSave = {
      ...current,
      history,
      elapsedMs,
      completed: solved,
      completedAt: solved ? Date.now() : undefined,
    }
    void commit(next)
    boardRef.current?.focus()
    if (solved) {
      const pushes = sokobanReplay(board, history).pushes
      const pending = { elapsedMs, moves: history.length, pushes, undos: next.undos }
      setResultPending(true)
      resultTimer.current = window.setTimeout(() => {
        setResultPending(false)
        setResult(pending)
      }, SOKOBAN_MOTION_MS + 2000)
    }
  }
  moveRef.current = move

  function undo() {
    const current = saveRef.current
    if (current.completed || !current.history.length) return
    const undone = current.history[current.history.length - 1]
    const history = current.history.slice(0, -1)
    const elapsedMs = takeElapsed()
    playMotion(oppositeDirection[undone])
    const next: SokobanSave = { ...current, history, elapsedMs, undos: current.undos + 1,
      completed: false, completedAt: undefined }
    void commit(next)
    boardRef.current?.focus()
  }

  function reset() {
    const current = saveRef.current
    if (current.completed) return
    const elapsedMs = takeElapsed()
    const next: SokobanSave = { ...current, history: [], elapsedMs, undos: current.undos + 1,
      completed: false, completedAt: undefined }
    if (motionTimer.current !== undefined) window.clearTimeout(motionTimer.current)
    if (resultTimer.current !== undefined) window.clearTimeout(resultTimer.current)
    setMotion(undefined)
    setResultPending(false)
    setResult(undefined)
    setFacing('right')
    void commit(next)
    boardRef.current?.focus()
  }

  function pointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (saveRef.current.completed || !event.isPrimary || event.button !== 0) return
    const target = event.target
    gesture.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      onBoard: target instanceof Element && Boolean(target.closest('.sokoban-board')),
    }
  }

  async function viewLeaderboard() {
    await sync?.().catch(() => undefined)
    leaderboard?.open()
  }

  async function playAgain() {
    if (!launch) return
    try {
      await launch(quickSokoban(randomId(), difficulty))
    } catch (error) {
      setProblem(errorMessage(error))
    }
  }

  const actions: CelebrationAction[] = [
    ...(canPlayAgain
      ? [{ kind: 'primary' as const, label: t('Play again'), onClick: playAgain }]
      : [{ kind: 'primary' as const, label: t(challenge ? 'Back to challenges' : 'Back to menu'), onClick: finish ?? leave }]),
    ...(canPlayAgain
      ? [{ kind: 'secondary' as const, label: t(challenge ? 'Back to challenges' : 'Back to menu'), onClick: finish ?? leave }]
      : []),
    ...(leaderboard ? [{ kind: 'secondary' as const, label: t('View leaderboard'), onClick: () => { void viewLeaderboard() } }] : []),
  ]

  const finished = save.completed && !result && !resultPending
  const mode = challenge ? t('Daily challenge') : t('Quick Play')

  return <section className="play-page sokoban-play" aria-labelledby="sokoban-title"
    onPointerDown={pointerDown}>
    <div className="game-navigation">
      <button className="text-button back" onClick={() => {
        void (async () => {
          if (!saveRef.current.completed) await checkpoint().catch(() => undefined)
          leave()
        })()
      }}><ArrowLeft size={17}/> {replay?.backLabel ?? t(challenge ? 'Back to challenges' : 'Back')}</button>
      <div className="game-nav-tools">
        {seedShare}
        {leaderboard && <button className="icon-button" aria-label={t('Leaderboard')} title={t('Leaderboard')}
          onClick={leaderboard.open}><Trophy size={18}/></button>}
      </div>
    </div>
    <header className="sokoban-heading">
      <h1 id="sokoban-title">{t('Sokoban')}</h1>
      <p className="sokoban-subtitle">{t('{mode} · {difficulty} · {width} × {height}', {
        mode, difficulty: t(difficulty as Message), width: content.width, height: content.height,
      })}</p>
    </header>
    <div className="sokoban-layout">
      <div className="sokoban-board-wrap">
        <div className="sokoban-board-frame">
          <SokobanBoard boardRef={boardRef} content={content} state={info.state} onMove={move}
            onUndo={undo} onReset={reset} label={t('Sokoban board')} disabled={complete}
            boxSprites={boxSprites} facing={facing} motion={motion}/>
        </div>
        {problem && <p className="error" role="alert">{t('Save failed. {detail}', { detail: knownMessage(t, problem) })}</p>}
        {finished && <section className="panel sokoban-finished" role="status">
          <h2>{t('Puzzle solved!')}</h2>
          <p>{displayTime(save.elapsedMs)} · {t('{count, plural, one {# move} other {# moves}}', { count: save.history.length })}</p>
          <div className="button-bar">
            {canPlayAgain && <button className="primary" onClick={playAgain}>{t('Play again')}</button>}
            <button className="secondary" onClick={finish ?? leave}>{t(challenge ? 'Back to challenges' : 'Back to menu')}</button>
            {leaderboard && <button className="secondary" onClick={() => { void viewLeaderboard() }}>{t('View leaderboard')}</button>}
          </div>
        </section>}
      </div>
      <aside className="sokoban-panel">
        <h2 className="sokoban-panel-title">{t('Puzzle status')}</h2>
        <div className="sokoban-stats">
          <div><span>{t('Time')}</span><strong>{displayTime(clockMs)}</strong></div>
          <div><span>{t('Eggs home')}</span><strong>{homes}/{targets}</strong></div>
        </div>
        <div className="sokoban-panel-divider" aria-hidden="true"/>
        <div className="sokoban-move">
          <h3>{t('Move')}</h3>
          <div className="sokoban-controls">
            <div className="sokoban-dpad" role="group" aria-label={t('Movement')}>
              <button type="button" className="sk-dpad-button sk-dpad-up" aria-label={t('Move up')}
                onClick={() => move('up')} disabled={complete}><ArrowUp size={26} aria-hidden="true"/></button>
              <button type="button" className="sk-dpad-button sk-dpad-left" aria-label={t('Move left')}
                onClick={() => move('left')} disabled={complete}><ArrowLeft size={26} aria-hidden="true"/></button>
              <button type="button" className="sk-dpad-button sk-dpad-down" aria-label={t('Move down')}
                onClick={() => move('down')} disabled={complete}><ArrowDown size={26} aria-hidden="true"/></button>
              <button type="button" className="sk-dpad-button sk-dpad-right" aria-label={t('Move right')}
                onClick={() => move('right')} disabled={complete}><ArrowRight size={26} aria-hidden="true"/></button>
            </div>
            <div className="sokoban-actions">
              <button type="button" className="secondary" onClick={undo} disabled={!save.history.length || complete}>
                <Undo2 size={17} aria-hidden="true"/> {t('Undo')}
              </button>
              <button type="button" className="secondary" onClick={reset} disabled={complete}>
                <RotateCcw size={17} aria-hidden="true"/> {t('Reset')}
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
    <p className="visually-hidden" aria-live="polite">
      {t('{home} of {count} eggs in nests.', { home: homes, count: targets })}
      {' '}{t('{moves} moves, {pushes} pushes.', { moves: info.moves, pushes: info.pushes })}
    </p>
    {result && <CelebrationOverlay reader={reader} theme="sokoban-theme"
      heading={t('Puzzle solved!')}
      result={{
        elapsedMs: result.elapsedMs,
        bestMs,
        stats: [
          { label: t('Moves'), value: String(result.moves) },
          { label: t('Pushes'), value: String(result.pushes) },
          { label: t('Undos'), value: String(result.undos) },
        ],
        saveNote: problem ? t('Save failed. {detail}', { detail: knownMessage(t, problem) }) : t('Saved'),
      }}
      actions={actions} celebrate={bestMs === undefined || result.elapsedMs < bestMs}
      onClose={() => setResult(undefined)}>{standingsPanel}</CelebrationOverlay>}
  </section>
}

export { sokobanDirections }
