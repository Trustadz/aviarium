import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import type { RuntimeClient, RuntimeCommandAction, RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { GameplayHeader } from '../../cartridge-design-system/src/index.js'
import { autoSolveTwenty48 } from '../src/auto-solve.js'
import {
  quickPlayVersion, type Twenty48Level, type Twenty48Save,
} from '../src/contracts.js'
import { createRandom } from '../src/random.js'
import {
  applyMove, maxTile, noMoves, tilesFromBoard, type Board, type Direction, type Tile,
} from '../src/rules.js'
import { handleTwenty48Key, Twenty48Board, useTwenty48Tiles } from './Twenty48Board.js'
import {
  displayTime, newGameLevel, presentationFacts, translator,
} from './helpers.js'

export interface RuntimeTwenty48Handle {
  command(action: RuntimeCommandAction): Promise<void>
  shutdown(): Promise<void>
}

interface RuntimeTwenty48Props {
  init: RuntimeInit
  client: RuntimeClient
  level: Twenty48Level
  initialSave: Twenty48Save
  onMounted: () => void
}

const maxElapsedMs = 365 * 86_400_000

function initialTiles(level: Twenty48Level, save: Twenty48Save) {
  const random = createRandom(level.seed ?? '', level.generatorVersion ?? quickPlayVersion)
  let board: Board = [...level.content.start]
  for (const move of save.moves) board = applyMove(board, move as Direction, random).board
  return { tiles: tilesFromBoard(board), random }
}

export const RuntimeTwenty48 = forwardRef<RuntimeTwenty48Handle, RuntimeTwenty48Props>(function RuntimeTwenty48({
  init, client, level, initialSave, onMounted,
}, ref) {
  const isGameplay = init.mode === 'gameplay'
  const t = useCallback((message: string, values?: Record<string, string | number>) =>
    translator(init)(message, values), [init])
  const initial = useRef<{ tiles: Tile[]; random: () => number } | undefined>(undefined)
  if (!initial.current) initial.current = initialTiles(level, initialSave)
  const { tiles, slide, settle, replace } = useTwenty48Tiles(initial.current.tiles)
  const [save, setSave] = useState(initialSave)
  const saveRef = useRef(save)
  saveRef.current = save
  const randomRef = useRef(initial.current.random)
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const [solving, setSolving] = useState(false)
  const solvingRef = useRef(solving)
  solvingRef.current = solving
  const [milestoneBlocked, setMilestoneBlocked] = useState(false)
  const milestoneBlockedRef = useRef(milestoneBlocked)
  milestoneBlockedRef.current = milestoneBlocked
  const milestoneInFlight = useRef(false)
  const started = useRef<number | undefined>(undefined)
  const touched = useRef(init.initialState !== undefined || initialSave.completed)
  const reported = useRef(false)
  const disposed = useRef(false)
  const checkpointChain = useRef<Promise<void>>(Promise.resolve())
  const boardRef = useRef<HTMLDivElement>(null)
  const actionTimer = useRef<number | undefined>(undefined)
  const pendingAction = useRef<'result' | 'milestone' | undefined>(undefined)

  const finished = save.completed
  const disabled = !isGameplay || paused || finished || solving || milestoneBlocked
  const challengeMode = Boolean(init.challenge)
  const subtitle = [
    challengeMode ? t('Daily challenge') : t('Quick Play'),
    level.difficulty ? t(level.difficulty) : t('Classic'),
  ].join(' · ')
  const canPlayAgain = init.allowNewGame && !challengeMode && !init.replay && !level.pack

  function takeElapsed() {
    const now = Date.now()
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || current.completed) return current.elapsedMs
    if (started.current === undefined) { started.current = now; return current.elapsedMs }
    const elapsed = Math.min(maxElapsedMs, current.elapsedMs + Math.max(0, now - started.current))
    started.current = now
    return elapsed
  }

  function queueCheckpoint(): Promise<void> {
    if (!isGameplay || disposed.current) return Promise.resolve()
    const current = saveRef.current
    if (!touched.current && !current.completed) return Promise.resolve()
    const data = { ...current, ...(current.playOptions ? { playOptions: { ...current.playOptions } } : {}) }
    const presentation = presentationFacts(data)
    checkpointChain.current = checkpointChain.current.then(async () => {
      if (disposed.current) return
      const ack = await client.checkpoint({ data, completed: data.completed, presentation })
      if (!ack.ok && ack.error !== 'runtime_closed' && ack.error !== 'state_change_not_allowed') {
        client.error('checkpoint_failed', ack.error ?? 'save_failed')
      }
    }).catch(() => undefined)
    return checkpointChain.current
  }

  function commit(next: Twenty48Save) {
    saveRef.current = next
    setSave(next)
    if (next.completed) started.current = undefined
    return queueCheckpoint()
  }

  function checkpoint() {
    if (!isGameplay || pausedRef.current || saveRef.current.completed) return Promise.resolve()
    return commit({ ...saveRef.current, elapsedMs: takeElapsed() })
  }

  function reportFinal(final: Twenty48Save) {
    if (!isGameplay || reported.current || disposed.current || !final.completed) return
    reported.current = true
    void (async () => {
      await queueCheckpoint()
      if (disposed.current) return
      client.result({
        title: t('Game over'),
        primary: final.score,
        metrics: [
          { label: t('Time'), value: final.elapsedMs, format: 'time' },
          { label: t('Highest tile'), value: maxTile(final.board) },
          { label: t('Moves'), value: final.moves.length },
        ],
        celebrate: final.score > (init.personalBest ?? 0),
        ranked: true,
        ...(canPlayAgain ? { newGame: true } : {}),
      })
    })()
  }

  function clearActionTimer() {
    if (actionTimer.current === undefined) return
    window.clearTimeout(actionTimer.current)
    actionTimer.current = undefined
  }

  function completeAction() {
    if (pausedRef.current || disposed.current) return
    const action = pendingAction.current
    if (!action) return
    pendingAction.current = undefined
    if (action === 'result') {
      if (!saveRef.current.completed) return
      reportFinal(saveRef.current)
      return
    }
    if (saveRef.current.completed) return
    milestoneInFlight.current = true
    setMilestoneBlocked(true)
    milestoneBlockedRef.current = true
    client.milestone(t('You reached 2048!'))
  }

  function scheduleAction(action: 'result' | 'milestone', delay: number) {
    pendingAction.current = action
    clearActionTimer()
    if (delay > 0) {
      actionTimer.current = window.setTimeout(() => {
        actionTimer.current = undefined
        completeAction()
      }, delay)
    } else {
      completeAction()
    }
  }

  function move(direction: Direction) {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || solvingRef.current || milestoneBlockedRef.current || current.completed) return
    const moved = slide(direction, randomRef.current)
    if (!moved) return
    const elapsedMs = takeElapsed()
    const reached = current.reached2048At ?? (moved.reached2048 ? elapsedMs : undefined)
    const completed = noMoves(moved.board)
    const next: Twenty48Save = {
      ...current,
      board: moved.board,
      score: current.score + moved.gain,
      moves: [...current.moves, direction],
      elapsedMs,
      reached2048At: reached,
      completed,
      completedAt: completed ? Date.now() : undefined,
    }
    touched.current = true
    void commit(next)
    if (completed) {
      scheduleAction('result', moved.mergeAnimationMs)
    } else if (moved.reached2048 && current.reached2048At === undefined) {
      setMilestoneBlocked(true)
      milestoneBlockedRef.current = true
      scheduleAction('milestone', moved.mergeAnimationMs)
    }
  }

  function pauseGame() {
    if (!isGameplay || pausedRef.current || finished) return
    const elapsedMs = takeElapsed()
    const next = { ...saveRef.current, elapsedMs }
    saveRef.current = next
    setSave(next)
    pausedRef.current = true
    setPaused(true)
    started.current = undefined
    // Finish any tile motion now that the platform hides the runtime. A pending
    // completion or milestone continues after Resume.
    settle()
    clearActionTimer()
    void queueCheckpoint()
  }

  function resumeGame() {
    if (!isGameplay || !pausedRef.current) return
    pausedRef.current = false
    setPaused(false)
    started.current = Date.now()
    if (milestoneInFlight.current) {
      milestoneInFlight.current = false
      setMilestoneBlocked(false)
      milestoneBlockedRef.current = false
      window.requestAnimationFrame(() => boardRef.current?.focus({ preventScroll: true }))
      return
    }
    if (pendingAction.current) {
      window.setTimeout(() => completeAction(), 0)
      return
    }
    window.requestAnimationFrame(() => boardRef.current?.focus({ preventScroll: true }))
  }

  function autoSolve() {
    if (!isGameplay || pausedRef.current || solvingRef.current || milestoneBlockedRef.current ||
        saveRef.current.completed || !init.testMode) return
    const completion = autoSolveTwenty48(level, saveRef.current)
    if (!completion) {
      client.error('test_completion_failed', 'test_completion_unavailable')
      return
    }
    setSolving(true)
    solvingRef.current = true
    try {
      const current = saveRef.current
      const elapsedMs = takeElapsed()
      const next: Twenty48Save = {
        ...current,
        board: completion.board,
        score: completion.score,
        moves: completion.moves,
        elapsedMs,
        reached2048At: current.reached2048At ?? (completion.reached2048 ? elapsedMs : undefined),
        completed: true,
        completedAt: Date.now(),
      }
      touched.current = true
      // Finish any in-flight animation, then show the terminal board. The
      // result opens immediately rather than waiting for a merge animation.
      replace(completion.board)
      void commit(next)
      pendingAction.current = 'result'
      completeAction()
    } finally {
      setSolving(false)
      solvingRef.current = false
    }
  }

  async function requestNewGame() {
    if (!isGameplay || !init.allowNewGame || init.challenge || init.replay || level.pack || solvingRef.current) return
    setSolving(true)
    solvingRef.current = true
    try {
      const next = newGameLevel(init, level)
      if (disposed.current) return
      client.newGame(next, init.playOptions)
    } catch (error) {
      if (!disposed.current)
        client.error('new_game_failed', error instanceof Error ? error.message : 'new_game_failed')
    } finally {
      if (!disposed.current) {
        setSolving(false)
        solvingRef.current = false
      }
    }
  }

  function cleanup() {
    if (disposed.current) return
    disposed.current = true
    clearActionTimer()
  }

  async function shutdown() {
    if (isGameplay && !disposed.current) {
      const current = saveRef.current
      if (!pausedRef.current && !current.completed) {
        saveRef.current = { ...current, elapsedMs: takeElapsed() }
      }
      await queueCheckpoint()
    }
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
        case 'testComplete':
          autoSolve()
          break
        case 'requestShare':
          client.error('share_unavailable', 'share_unavailable')
          break
        case 'newGame':
          await requestNewGame()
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
    if (!isGameplay || paused || finished) { started.current = undefined; return }
    started.current = Date.now()
  }, [isGameplay, paused, finished])

  useEffect(() => {
    if (!isGameplay || paused || finished) return
    const timer = window.setInterval(() => {
      if (touched.current) void checkpoint()
    }, 5000)
    return () => window.clearInterval(timer)
    // checkpoint reads refs; the effect follows the active state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isGameplay, paused, finished])

  useEffect(() => {
    const active = isGameplay && !finished
    client.status({
      back: true,
      autoSolve: init.testMode && active && !paused && !solving && !milestoneBlocked,
      reset: false,
      share: false,
      pauseResume: active && !solving && !milestoneBlocked,
    }, finished)
  }, [client, init, isGameplay, finished, paused, solving, milestoneBlocked])

  useEffect(() => {
    const handlePointer = () => { document.body.dataset.input = 'pointer' }
    window.addEventListener('pointerdown', handlePointer, true)
    return () => window.removeEventListener('pointerdown', handlePointer, true)
  }, [])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      document.body.dataset.input = 'keyboard'
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'p') {
        event.preventDefault()
        if (isGameplay && !finished && !solvingRef.current && !milestoneBlockedRef.current)
          client.controlRequest(pausedRef.current ? 'resume' : 'pause')
      } else if (event.key === 'Escape') {
        event.preventDefault()
        client.controlRequest('back')
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })

  useEffect(() => {
    onMounted()
    if (isGameplay && saveRef.current.completed) reportFinal(saveRef.current)
    // The initial completed state is the only report not triggered by a move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => cleanup(), [])

  useEffect(() => {
    if (!isGameplay || initialSave.completed) return
    boardRef.current?.focus({ preventScroll: true })
  }, [isGameplay, initialSave.completed])

  function keyboard(event: ReactKeyboardEvent<HTMLDivElement>) {
    if (disabled) return
    handleTwenty48Key(event, move)
  }

  return <section className="cds cds-gameplay-page play-page twenty48-play" aria-labelledby="twenty48-title"
    data-finished={finished || undefined}>
    <GameplayHeader titleId="twenty48-title" title={t('2048')} subtitle={subtitle}
      score={save.score} bestScore={init.personalBest ?? null}
      labels={init.platformLabels} locale={init.locale}/>
    <div className="twenty48-board-wrap">
      <Twenty48Board boardRef={boardRef} tiles={tiles} label={t('2048 board')}
        move={move} onKeyDown={keyboard} translate={t} disabled={disabled}/>
      {save.reached2048At !== undefined && <p className="badge twenty48-goal-badge">
        {t('2048 reached in {time}', { time: displayTime(save.reached2048At) })}</p>}
    </div>
    <p className="visually-hidden" aria-live="polite">
      {t('Score {score}. Highest tile {tile}. {moves} moves.', {
        score: save.score, tile: maxTile(save.board), moves: save.moves.length,
      })}
    </p>
  </section>
})
