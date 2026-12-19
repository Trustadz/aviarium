import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Undo2 } from 'lucide-react'
import type {
  RuntimeClient, RuntimeCommandAction, RuntimeInit,
} from '../../cartridge-runtime/src/index.js'
import {
  sokobanBoxesOnTargets, sokobanIsSolved, sokobanMove, sokobanReplay, sokobanStep,
  sokobanTrackBoxes, type SokobanBoard as SokobanBoardModel, type SokobanContent, type SokobanDirection,
  type SokobanState,
} from '../src/board.js'
import type { SokobanLevel, SokobanSave } from '../src/contracts.js'
import {
  displayTime, newGameLevel, presentationFacts, shareCode as makeShareCode, translate as makeTranslate,
} from './helpers.js'
import { SokobanBoard, swipeDirection } from './ui/SokobanBoard.js'
import { SOKOBAN_MOTION_MS, sokobanMotionDuration, type SokobanMotion } from './ui/SokobanArt.js'

export interface RuntimeSokobanHandle {
  command(action: RuntimeCommandAction): Promise<void>
  shutdown(): Promise<void>
}

interface RuntimeSokobanProps {
  init: RuntimeInit
  client: RuntimeClient
  level: SokobanLevel
  content: SokobanContent
  board: SokobanBoardModel
  initialSave: SokobanSave
  onMounted: () => void
}

interface GestureStart {
  id: number
  x: number
  y: number
  onBoard: boolean
  handled?: true
}

const maxElapsedMs = 365 * 86_400_000

function replayState(board: SokobanBoardModel, history: readonly SokobanDirection[]) {
  try { return sokobanReplay(board, history) } catch {
    return { state: { player: board.player, boxes: board.boxes } satisfies SokobanState, moves: 0, pushes: 0, solved: false }
  }
}

export const RuntimeSokoban = forwardRef<RuntimeSokobanHandle, RuntimeSokobanProps>(function RuntimeSokoban({
  init, client, level, content, board, initialSave, onMounted,
}, ref) {
  const isGameplay = init.mode === 'gameplay'
  const t = useCallback((message: string, values?: Record<string, string | number>) =>
    makeTranslate(init, message, values), [init])
  const [save, setSave] = useState(initialSave)
  const [clockMs, setClockMs] = useState(initialSave.elapsedMs)
  const [paused, setPaused] = useState(false)
  const [solving, setSolving] = useState(false)
  const [facing, setFacing] = useState<SokobanDirection>(() =>
    initialSave.history.length ? initialSave.history[initialSave.history.length - 1]! : 'right')
  const [motion, setMotion] = useState<SokobanMotion>()
  const saveRef = useRef(save)
  const pausedRef = useRef(paused)
  const solvingRef = useRef(solving)
  const boardRef = useRef<HTMLDivElement>(null)
  const started = useRef<number | undefined>(undefined)
  const touched = useRef(init.initialState !== undefined || initialSave.completed)
  const reported = useRef(false)
  const resultScheduled = useRef(false)
  const resultTimer = useRef<number | undefined>(undefined)
  const motionTimer = useRef<number | undefined>(undefined)
  const disposed = useRef(false)
  const gesture = useRef<GestureStart | undefined>(undefined)
  const suppressSwipeClick = useRef(false)
  const moveRef = useRef<(direction: SokobanDirection) => void>(() => undefined)
  const checkpointChain = useRef<Promise<void>>(Promise.resolve())
  const worker = useRef<Worker | undefined>(undefined)
  const workerUrl = useRef<string | undefined>(undefined)
  const workerRequest = useRef(0)
  const workerPending = useRef(new Map<string, {
    resolve(value: { status: string; directions: readonly SokobanDirection[] }): void
    reject(error: Error): void
  }>())
  saveRef.current = save
  pausedRef.current = paused
  solvingRef.current = solving

  const info = replayState(board, save.history)
  const homes = sokobanBoxesOnTargets(board, info.state)
  const targets = board.targets.size
  const boxSprites = useMemo(() => {
    try { return sokobanTrackBoxes(board, save.history) } catch {
      return board.boxes.map((cell, id) => ({ id, cell }))
    }
  }, [board, save.history])
  const difficulty = level.difficulty ?? 'Easy'
  const share = useMemo(() => makeShareCode(init, level), [init, level])
  const complete = save.completed
  const disabled = !isGameplay || paused || complete || solving

  function takeElapsed() {
    const now = Date.now()
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || current.completed || started.current === undefined)
      return current.elapsedMs
    const elapsed = Math.min(maxElapsedMs, current.elapsedMs + Math.max(0, now - started.current))
    started.current = now
    return elapsed
  }

  function queueCheckpoint(): Promise<void> {
    if (!isGameplay || disposed.current) return Promise.resolve()
    if (!touched.current && !saveRef.current.completed) return Promise.resolve()
    const current = saveRef.current
    const data = { ...current, ...(current.playOptions ? { playOptions: { ...current.playOptions } } : {}) }
    const presentation = presentationFacts(level, current)
    checkpointChain.current = checkpointChain.current.then(async () => {
      if (disposed.current) return
      const ack = await client.checkpoint({ data, completed: data.completed, presentation })
      if (!ack.ok && ack.error !== 'runtime_closed' && ack.error !== 'state_change_not_allowed') {
        client.error('checkpoint_failed', ack.error ?? 'save_failed')
      }
    }).catch(() => undefined)
    return checkpointChain.current
  }

  function commit(next: SokobanSave) {
    saveRef.current = next
    setSave(next)
    setClockMs(next.elapsedMs)
    if (next.completed) started.current = undefined
    return queueCheckpoint()
  }

  function checkpoint() {
    if (!isGameplay || pausedRef.current || saveRef.current.completed) return Promise.resolve()
    const next = { ...saveRef.current, elapsedMs: takeElapsed() }
    saveRef.current = next
    setSave(next)
    setClockMs(next.elapsedMs)
    return queueCheckpoint()
  }

  function playMotion(next: SokobanMotion) {
    if (motionTimer.current !== undefined) window.clearTimeout(motionTimer.current)
    setFacing(next.direction)
    setMotion(next)
    motionTimer.current = window.setTimeout(() => setMotion(undefined), sokobanMotionDuration(next))
  }

  function focusBoard() {
    if (isGameplay && !pausedRef.current && !saveRef.current.completed && !solvingRef.current)
      boardRef.current?.focus({ preventScroll: true })
  }

  function scheduleResult() {
    if (resultScheduled.current) return
    resultScheduled.current = true
    if (resultTimer.current !== undefined) window.clearTimeout(resultTimer.current)
    resultTimer.current = window.setTimeout(() => {
      resultTimer.current = undefined
      resultScheduled.current = false
      void finishRun()
    }, SOKOBAN_MOTION_MS + 300)
  }

  async function finishRun() {
    if (!isGameplay || reported.current || !saveRef.current.completed) return
    // Queue the final save, but show the result without waiting for the
    // platform acknowledgement. The platform's save/navigation actions still
    // wait for the local save chain.
    void queueCheckpoint()
    if (reported.current || disposed.current) return
    reported.current = true
    const final = saveRef.current
    client.result({
      title: t('Puzzle solved!'),
      primary: final.elapsedMs,
      metrics: [
        { label: t('Moves'), value: final.history.length },
        { label: t('Undos'), value: final.undos },
      ],
      celebrate: init.bestMs === undefined || final.elapsedMs < init.bestMs,
      ranked: true,
      ...(init.allowNewGame && !init.challenge && !init.replay ? { newGame: true } : {}),
    })
  }

  function move(direction: SokobanDirection) {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || solvingRef.current || current.completed) return
    const snapshot = replayState(board, current.history)
    const moved = sokobanMove(board, snapshot.state, direction)
    if (!moved) {
      playMotion({ direction, step: current.history.length + 1, blocked: true })
      focusBoard()
      return
    }
    const ahead = sokobanStep(snapshot.state.player, direction, content.width, content.height)
    const beyond = ahead === undefined ? undefined : sokobanStep(ahead, direction, content.width, content.height)
    const history = [...current.history, direction]
    playMotion({ direction, step: history.length, pushedTo: moved.pushed ? beyond : undefined })
    const solved = sokobanIsSolved(board, moved.state)
    touched.current = true
    const next: SokobanSave = {
      ...current,
      history,
      elapsedMs: takeElapsed(),
      completed: solved,
      completedAt: solved ? Date.now() : undefined,
    }
    void commit(next)
    focusBoard()
    if (solved) scheduleResult()
  }

  function undo() {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || solvingRef.current || current.completed || !current.history.length) return
    const undone = current.history[current.history.length - 1]!
    const history = current.history.slice(0, -1)
    const elapsedMs = takeElapsed()
    const previous = replayState(board, history).state
    const ahead = sokobanStep(previous.player, undone, content.width, content.height)
    playMotion({
      direction: undone, step: current.history.length, reverse: true,
      pushedTo: ahead !== undefined && previous.boxes.includes(ahead) ? ahead : undefined,
    })
    touched.current = true
    const next: SokobanSave = {
      ...current, history, elapsedMs, undos: current.undos + 1, completed: false, completedAt: undefined,
    }
    void commit(next)
    focusBoard()
  }

  function resetGame() {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || solvingRef.current || current.completed) return
    if (resultTimer.current !== undefined) window.clearTimeout(resultTimer.current)
    resultTimer.current = undefined
    resultScheduled.current = false
    reported.current = false
    if (motionTimer.current !== undefined) window.clearTimeout(motionTimer.current)
    motionTimer.current = undefined
    setMotion(undefined)
    setFacing('right')
    touched.current = true
    const elapsedMs = takeElapsed()
    const next: SokobanSave = {
      ...current, history: [], elapsedMs, undos: current.undos + 1, completed: false, completedAt: undefined,
    }
    void commit(next)
    focusBoard()
  }

  function pauseGame() {
    if (!isGameplay || saveRef.current.completed || pausedRef.current) return
    const elapsedMs = takeElapsed()
    setPaused(true)
    pausedRef.current = true
    started.current = undefined
    const next = { ...saveRef.current, elapsedMs }
    saveRef.current = next
    setSave(next)
    setClockMs(elapsedMs)
    void queueCheckpoint()
  }

  function resumeGame() {
    if (!isGameplay || saveRef.current.completed || !pausedRef.current) return
    setPaused(false)
    pausedRef.current = false
    started.current = Date.now()
    focusBoard()
  }

  function ensureWorker() {
    if (worker.current) return worker.current
    const source = init.workers['sokoban-solver']
    if (!source) throw new Error('worker_missing')
    workerUrl.current = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
    const active = new Worker(workerUrl.current)
    active.onmessage = event => {
      const message = event.data as { id?: unknown; status?: unknown; directions?: unknown; error?: unknown }
      if (typeof message?.id !== 'string') return
      const pending = workerPending.current.get(message.id)
      if (!pending) return
      workerPending.current.delete(message.id)
      if (typeof message.error === 'string') {
        pending.reject(new Error(message.error))
        return
      }
      pending.resolve({
        status: typeof message.status === 'string' ? message.status : 'inconclusive',
        directions: Array.isArray(message.directions) ? message.directions as SokobanDirection[] : [],
      })
    }
    active.onerror = () => {
      for (const pending of workerPending.current.values()) pending.reject(new Error('worker_failed'))
      workerPending.current.clear()
    }
    worker.current = active
    return active
  }

  function askWorker(): Promise<{ status: string; directions: readonly SokobanDirection[] }> {
    const active = ensureWorker()
    const id = String(++workerRequest.current)
    return new Promise((resolve, reject) => {
      workerPending.current.set(id, { resolve, reject })
      active.postMessage({ id, content, history: saveRef.current.history })
      window.setTimeout(() => {
        const pending = workerPending.current.get(id)
        if (!pending) return
        workerPending.current.delete(id)
        reject(new Error('worker_timeout'))
      }, 30_000)
    })
  }

  async function testComplete() {
    if (!isGameplay || pausedRef.current || solvingRef.current || saveRef.current.completed || !init.testMode) return
    setSolving(true)
    solvingRef.current = true
    try {
      const result = await askWorker()
      if (disposed.current) return
      if (result.status !== 'solved') throw new Error('test_completion_unavailable')
      touched.current = true
      const current = saveRef.current
      const history = [...current.history, ...result.directions]
      const replay = sokobanReplay(board, history)
      if (!replay.solved) throw new Error('test_completion_invalid')
      setSolving(false)
      solvingRef.current = false
      const next: SokobanSave = {
        ...current,
        elapsedMs: takeElapsed(),
        history,
        completed: true,
        completedAt: Date.now(),
      }
      void commit(next)
      scheduleResult()
    } catch (error) {
      setSolving(false)
      solvingRef.current = false
      client.error('test_completion_failed', error instanceof Error ? error.message : 'test_completion_failed')
    }
  }

  function requestShare() {
    if (share) client.share({ kind: 'seed', code: share })
    else client.error('share_unavailable', 'share_unavailable')
  }

  function requestNewGame() {
    if (!isGameplay || !init.allowNewGame || init.challenge || init.replay) return
    client.newGame(newGameLevel(level), init.playOptions)
  }

  function requestReset() {
    if (!isGameplay || pausedRef.current || solveOrComplete()) return
    client.controlRequest('reset')
  }

  function solveOrComplete() {
    return solvingRef.current || saveRef.current.completed
  }

  function cleanup() {
    if (disposed.current) return
    disposed.current = true
    if (motionTimer.current !== undefined) window.clearTimeout(motionTimer.current)
    motionTimer.current = undefined
    if (resultTimer.current !== undefined) window.clearTimeout(resultTimer.current)
    resultTimer.current = undefined
    for (const pending of workerPending.current.values()) pending.reject(new Error('runtime_closed'))
    workerPending.current.clear()
    worker.current?.terminate()
    worker.current = undefined
    if (workerUrl.current) URL.revokeObjectURL(workerUrl.current)
    workerUrl.current = undefined
  }

  async function shutdown() {
    await queueCheckpoint()
    cleanup()
  }

  useImperativeHandle(ref, () => ({
    async command(action) {
      switch (action) {
        case 'pause':
        case 'suspend':
          pauseGame()
          break
        case 'resume':
          resumeGame()
          break
        case 'reset':
          resetGame()
          break
        case 'testComplete':
          await testComplete()
          break
        case 'requestShare':
          requestShare()
          break
        case 'newGame':
          requestNewGame()
          break
        case 'checkpoint':
          await queueCheckpoint()
          break
        case 'shutdown':
          await shutdown()
          break
      }
    },
    shutdown,
  }))

  useEffect(() => {
    if (!isGameplay || paused || save.completed) { setClockMs(save.elapsedMs); return }
    if (started.current === undefined) started.current = Date.now()
    const tick = () => {
      if (started.current === undefined) return
      setClockMs(Math.min(maxElapsedMs, saveRef.current.elapsedMs + Math.max(0, Date.now() - started.current)))
    }
    tick()
    const timer = window.setInterval(tick, 500)
    return () => window.clearInterval(timer)
  }, [isGameplay, paused, save.completed, save.elapsedMs])

  useEffect(() => {
    if (!isGameplay || paused || save.completed) return
    const timer = window.setInterval(() => {
      if (touched.current) void checkpoint()
    }, 5000)
    return () => window.clearInterval(timer)
    // checkpoint reads refs; the effect follows the active state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGameplay, paused, save.completed])

  useEffect(() => {
    const active = isGameplay && !save.completed
    client.status({
      back: true,
      autoSolve: init.testMode && active && !paused && !solving,
      reset: init.capabilities.reset && active && !paused && !solving,
      share: (init.mode === 'gameplay' || init.mode === 'review') && init.capabilities.seedSharing && Boolean(share),
      pauseResume: active && !solving,
    }, save.completed)
  }, [client, init, isGameplay, save.completed, paused, solving, share])

  useEffect(() => {
    const handlePointer = () => { document.body.dataset.input = 'pointer' }
    window.addEventListener('pointerdown', handlePointer, true)
    return () => window.removeEventListener('pointerdown', handlePointer, true)
  }, [])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      document.body.dataset.input = 'keyboard'
      if (event.defaultPrevented || event.repeat) return
      const key = event.key.toLowerCase()
      if (key === 'r') {
        event.preventDefault()
        requestReset()
      } else if (key === 'p') {
        event.preventDefault()
        client.controlRequest('pause')
      } else if (event.key === 'Escape') {
        event.preventDefault()
        client.controlRequest('back')
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })

  useEffect(() => {
    const handleSwipe = (event: PointerEvent) => {
      const start = gesture.current
      if (!start || start.id !== event.pointerId || start.onBoard || start.handled || saveRef.current.completed) return
      const direction = swipeDirection(event.clientX - start.x, event.clientY - start.y)
      if (!direction) return
      start.handled = true
      suppressSwipeClick.current = true
      moveRef.current(direction)
    }
    const cancel = (event: PointerEvent) => {
      if (gesture.current?.id === event.pointerId) gesture.current = undefined
    }
    const up = (event: PointerEvent) => {
      handleSwipe(event)
      cancel(event)
    }
    const clear = () => {
      gesture.current = undefined
      suppressSwipeClick.current = false
    }
    const click = (event: MouseEvent) => {
      const target = event.target
      if (!suppressSwipeClick.current || !event.detail ||
        !(target instanceof Element) || !target.closest('.sokoban-play')) return
      suppressSwipeClick.current = false
      event.preventDefault()
      event.stopPropagation()
    }
    document.addEventListener('pointermove', handleSwipe, true)
    document.addEventListener('pointerup', up, true)
    document.addEventListener('pointercancel', cancel, true)
    window.addEventListener('blur', clear)
    document.addEventListener('click', click, true)
    return () => {
      document.removeEventListener('pointermove', handleSwipe, true)
      document.removeEventListener('pointerup', up, true)
      document.removeEventListener('pointercancel', cancel, true)
      window.removeEventListener('blur', clear)
      document.removeEventListener('click', click, true)
    }
  }, [])

  useEffect(() => {
    onMounted()
    if (isGameplay && saveRef.current.completed) {
      const timer = window.setTimeout(() => { void finishRun() }, 0)
      return () => window.clearTimeout(timer)
    }
  }, [])

  useEffect(() => () => cleanup(), [])

  moveRef.current = move

  function pointerDown(event: ReactPointerEvent<HTMLElement>) {
    if (!event.isPrimary || event.button !== 0) return
    suppressSwipeClick.current = false
    if (!isGameplay || pausedRef.current || saveRef.current.completed || solvingRef.current) return
    const target = event.target
    gesture.current = {
      id: event.pointerId, x: event.clientX, y: event.clientY,
      onBoard: target instanceof Element && Boolean(target.closest('.sokoban-board')),
    }
  }

  const mode = init.challenge ? t('Daily challenge') : t('Quick Play')
  const directionLabels: Record<SokobanDirection, string> = {
    up: t('Move up'), down: t('Move down'), left: t('Move left'), right: t('Move right'),
  }

  return <section className="play-page sokoban-play" aria-labelledby="sokoban-title"
    onPointerDown={pointerDown}>
    <header className="sokoban-heading">
      <h1 id="sokoban-title">{t('Sokoban')}</h1>
      <p className="sokoban-subtitle">{t('{mode} · {difficulty} · {width} × {height}', {
        mode, difficulty: t(difficulty), width: content.width, height: content.height,
      })}</p>
    </header>
    <div className="sokoban-layout">
      <div className="sokoban-board-wrap">
        <SokobanBoard boardRef={boardRef} content={content} state={info.state} onMove={move}
          onUndo={undo} onReset={requestReset} label={t('Sokoban board')} disabled={disabled}
          boxSprites={boxSprites} facing={facing} motion={motion} translate={t}/>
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
              <button type="button" className="sk-dpad-button sk-dpad-up" aria-label={directionLabels.up}
                onClick={() => move('up')} disabled={disabled}><ArrowUp size={26} aria-hidden="true"/></button>
              <button type="button" className="sk-dpad-button sk-dpad-left" aria-label={directionLabels.left}
                onClick={() => move('left')} disabled={disabled}><ArrowLeft size={26} aria-hidden="true"/></button>
              <button type="button" className="sk-dpad-button sk-dpad-down" aria-label={directionLabels.down}
                onClick={() => move('down')} disabled={disabled}><ArrowDown size={26} aria-hidden="true"/></button>
              <button type="button" className="sk-dpad-button sk-dpad-right" aria-label={directionLabels.right}
                onClick={() => move('right')} disabled={disabled}><ArrowRight size={26} aria-hidden="true"/></button>
            </div>
            <div className="sokoban-actions">
              <button type="button" className="cds-button cds-button--quiet secondary undo-button" onClick={undo} disabled={!save.history.length || disabled}>
                <Undo2 size={17} aria-hidden="true"/> {t('Undo move')}
              </button>
            </div>
          </div>
        </div>
      </aside>
    </div>
    <p className="visually-hidden live" aria-live="polite">
      {t('{home} of {count} eggs in nests.', { home: homes, count: targets })}
      {' '}{t('{moves} moves, {pushes} pushes.', { moves: info.moves, pushes: info.pushes })}
    </p>
  </section>
})

