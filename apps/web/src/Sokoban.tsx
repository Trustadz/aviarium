import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, RotateCcw, Trophy, Undo2 } from 'lucide-react'
import {
  parseSokobanContent, sokobanBoard, sokobanBoxesOnTargets, sokobanDirections, sokobanIsSolved,
  sokobanMove, sokobanReplay, sokobanStep, sokobanTiers, type SokobanDirection, type SokobanTier,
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
import { SokobanBoard } from './SokobanBoard.js'
import { proveSokobanDeadlockAsync } from './sokoban-client.js'

interface SokobanResult {
  elapsedMs: number
  moves: number
  pushes: number
  undos: number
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
  const [feedback, setFeedback] = useState('')
  const [problem, setProblem] = useState('')
  const [deadlock, setDeadlock] = useState('')
  const [result, setResult] = useState<SokobanResult>()
  const boardRef = useRef<HTMLDivElement>(null)
  const saveRef = useRef(save)
  const persistRef = useRef(persist)
  persistRef.current = persist
  const started = useRef(Date.now())
  const writeVersion = useRef(0)
  const deadlockSeq = useRef(0)
  const deadlockTimer = useRef<number | undefined>(undefined)
  saveRef.current = save

  const info = replayState(board, save.history)
  const homes = sokobanBoxesOnTargets(board, info.state)
  const targets = board.targets.size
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

  function cancelDeadlock() {
    deadlockSeq.current += 1
    if (deadlockTimer.current !== undefined) window.clearTimeout(deadlockTimer.current)
    deadlockTimer.current = undefined
    setDeadlock('')
  }

  function scheduleDeadlock() {
    cancelDeadlock()
    const sequence = deadlockSeq.current
    deadlockTimer.current = window.setTimeout(() => {
      if (sequence !== deadlockSeq.current || saveRef.current.completed) return
      const snapshot = replayState(board, saveRef.current.history)
      if (snapshot.solved) return
      void proveSokobanDeadlockAsync(content, snapshot.state).then(status => {
        if (sequence !== deadlockSeq.current || saveRef.current.completed) return
        if (status === 'deadlock') {
          setDeadlock(t('No solution from here. Undo a move or reset.'))
          setFeedback('')
        }
      })
    }, 1000)
  }

  useEffect(() => {
    boardRef.current?.focus()
    // A resumed attempt may already be deadlocked. Check it after the same
    // one-second playtest delay used for a fresh move.
    if (!saveRef.current.completed && saveRef.current.history.length) scheduleDeadlock()
    // The mount-only check deliberately reads the initial save.
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  useEffect(() => () => {
    if (deadlockTimer.current !== undefined) window.clearTimeout(deadlockTimer.current)
  }, [])

  function blockedMessage(current: ReturnType<typeof replayState>['state'], direction: SokobanDirection) {
    const next = sokobanStep(current.player, direction, content.width, content.height)
    const boxAhead = next !== undefined && current.boxes.includes(next)
    return boxAhead ? t('That pod has no room behind it.') : t('A hedge blocks the way.')
  }

  function move(direction: SokobanDirection) {
    const current = saveRef.current
    if (current.completed) return
    const snapshot = replayState(board, current.history)
    const moved = sokobanMove(board, snapshot.state, direction)
    if (!moved) { setFeedback(blockedMessage(snapshot.state, direction)); return }
    cancelDeadlock()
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
    setFeedback(solved ? t('Every pod found its nest.') : moved.pushed ? t('Pushed a pod.') : '')
    void commit(next)
    boardRef.current?.focus()
    if (solved) {
      const pushes = sokobanReplay(board, history).pushes
      setResult({ elapsedMs, moves: history.length, pushes, undos: next.undos })
    } else {
      scheduleDeadlock()
    }
  }

  function undo() {
    const current = saveRef.current
    if (current.completed || !current.history.length) return
    const history = current.history.slice(0, -1)
    const elapsedMs = takeElapsed()
    cancelDeadlock()
    const next: SokobanSave = { ...current, history, elapsedMs, undos: current.undos + 1,
      completed: false, completedAt: undefined }
    void commit(next)
    setFeedback(t('Stepped back one move.'))
    boardRef.current?.focus()
  }

  function reset() {
    const current = saveRef.current
    if (current.completed) return
    const elapsedMs = takeElapsed()
    cancelDeadlock()
    const next: SokobanSave = { ...current, history: [], elapsedMs, undos: current.undos + 1,
      completed: false, completedAt: undefined }
    setResult(undefined)
    void commit(next)
    setFeedback(t('Board reset.'))
    boardRef.current?.focus()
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

  const finished = save.completed && !result

  return <section className="play-page sokoban-play" aria-labelledby="sokoban-title">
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
    <div className="sokoban-heading">
      <div>
        <p className="eyebrow">{challenge ? t('Daily challenge') : t('Quick Play')}</p>
        <h1 id="sokoban-title">{t('Sokoban')}</h1>
        <p className="muted">{t('{difficulty} · {width} × {height}', {
          difficulty: t(difficulty as Message), width: content.width, height: content.height,
        })}</p>
      </div>
      <div className="sokoban-stats">
        <div><span>{t('Time')}</span><strong>{displayTime(clockMs)}</strong></div>
        <div><span>{t('Pods home')}</span><strong>{homes}/{targets}</strong></div>
      </div>
    </div>
    <div className="sokoban-layout">
      <div className="sokoban-board-wrap">
        <SokobanBoard boardRef={boardRef} content={content} state={info.state} onMove={move}
          onUndo={undo} onReset={reset} label={t('Sokoban board')} disabled={complete}/>
        {problem && <p className="error" role="alert">{t('Save failed. {detail}', { detail: knownMessage(t, problem) })}</p>}
        {finished && <section className="panel sokoban-finished" role="status">
          <h2>{t('Nest complete!')}</h2>
          <p>{displayTime(save.elapsedMs)} · {t('{count, plural, one {# move} other {# moves}}', { count: save.history.length })}</p>
          <div className="button-bar">
            {canPlayAgain && <button className="primary" onClick={playAgain}>{t('Play again')}</button>}
            <button className="secondary" onClick={finish ?? leave}>{t(challenge ? 'Back to challenges' : 'Back to menu')}</button>
            {leaderboard && <button className="secondary" onClick={() => { void viewLeaderboard() }}>{t('View leaderboard')}</button>}
          </div>
        </section>}
      </div>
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
        {deadlock && <div className="sokoban-deadlock" role="alert">
          <strong>{t('Deadlocked')}</strong>
          <p>{deadlock}</p>
          <button type="button" className="secondary" onClick={undo}>{t('Undo a move')}</button>
        </div>}
        {!deadlock && <p className="sokoban-feedback" role="status">{feedback || (complete ? t('Every pod found its nest.') : t('Push a pod. Walking into it moves it one square.'))}</p>}
      </div>
    </div>
    <p className="visually-hidden" aria-live="polite">
      {deadlock || feedback}{deadlock || feedback ? ' ' : ''}
      {t('{home} of {count} pods home.', { home: homes, count: targets })}
      {' '}{t('{moves} moves, {pushes} pushes.', { moves: info.moves, pushes: info.pushes })}
    </p>
    {result && <CelebrationOverlay reader={reader} theme="sokoban-theme"
      heading={t('Nest complete!')}
      result={{
        elapsedMs: result.elapsedMs,
        bestMs,
        description: t('Every pod is home.'),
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
