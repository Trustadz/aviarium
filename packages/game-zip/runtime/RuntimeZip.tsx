import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState,
} from 'react'
import { Lightbulb, Undo2 } from 'lucide-react'
import type { RuntimeClient, RuntimeCommandAction, RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { GameplayHeader } from '../../cartridge-design-system/src/index.js'
import {
  pauseZipHintCooldown, resumeZipHintCooldown, zipHintCooldownRemaining, zipHintCooldownRemainingWhilePaused,
  type ZipLevel, type ZipSave,
} from '../src/contracts.js'
import { zipCountSolutions } from '../src/graph.js'
import {
  parseZipContent, zipCellCount, zipPlayableSet, zipShapeName, zipShapeTitles, zipStep, zipTiers,
  type ZipTier,
} from '../src/rules.js'
import { ZipBoard } from './ZipBoard.js'
import {
  effectivePreferences, newGameLevel, presentationFacts, translator, zipShareCode,
} from './helpers.js'

export interface RuntimeZipHandle {
  command(action: RuntimeCommandAction): Promise<void>
  shutdown(): Promise<void>
}

interface RuntimeZipProps {
  init: RuntimeInit
  client: RuntimeClient
  level: ZipLevel
  initialSave: ZipSave
  onMounted: () => void
  /** Live reader state from the runtime settings handshake. */
  reader?: boolean
}

const maxElapsedMs = 365 * 86_400_000
const hintCooldownMs = 7_000

export const RuntimeZip = forwardRef<RuntimeZipHandle, RuntimeZipProps>(function RuntimeZip({
  init, client, level, initialSave, onMounted, reader,
}, ref) {
  const isGameplay = init.mode === 'gameplay'
  const t = useCallback((message: string, values?: Record<string, string | number>) =>
    translator(init)(message, values), [init])
  const preferences = useMemo(() => effectivePreferences(init), [init])
  const content = useMemo(() => parseZipContent(level.content), [level])
  const playable = useMemo(() => zipPlayableSet(content), [content])
  const cells = zipCellCount(content)
  const challengeMode = Boolean(init.challenge)
  const viewer = reader ?? init.reader
  const showHints = preferences.zipHints !== false
  const showTimer = preferences.zipTimer !== false && !viewer
  const [save, setSave] = useState(initialSave)
  const saveRef = useRef(save)
  saveRef.current = save
  const [clockMs, setClockMs] = useState(initialSave.elapsedMs)
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const [solving, setSolving] = useState(false)
  const solvingRef = useRef(solving)
  solvingRef.current = solving
  const [hintNow, setHintNow] = useState(() => Date.now())
  const started = useRef<number | undefined>(undefined)
  const touched = useRef(init.initialState !== undefined || initialSave.completed)
  const reported = useRef(false)
  const disposed = useRef(false)
  const checkpointChain = useRef<Promise<void>>(Promise.resolve())
  const boardRef = useRef<HTMLDivElement>(null)
  const solutionRef = useRef<number[] | undefined>(undefined)

  const finished = save.completed
  const disabled = !isGameplay || paused || finished || solving
  const share = useMemo(() => zipShareCode(init, level), [init, level])
  const canPlayAgain = init.allowNewGame && !challengeMode && !init.replay && !level.pack
  const hintCooldown = save.hintCooldownPausedAt !== undefined
    ? zipHintCooldownRemainingWhilePaused(save, hintNow)
    : zipHintCooldownRemaining(save, hintNow)
  const hintCoolingDown = hintCooldown > 0
  const hintProgress = hintCoolingDown
    ? Math.min(1, Math.max(0, 1 - hintCooldown / hintCooldownMs)) : 1

  useEffect(() => {
    setHintNow(Date.now())
  }, [save.hintCooldownUntil, save.hintCooldownPausedAt])

  useEffect(() => {
    if (paused || finished || !hintCoolingDown) return
    const timer = window.setInterval(() => setHintNow(Date.now()), 100)
    return () => window.clearInterval(timer)
  }, [paused, finished, hintCoolingDown])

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

  function commit(next: ZipSave) {
    saveRef.current = next
    setSave(next)
    setClockMs(next.elapsedMs)
    if (next.completed) started.current = undefined
    return queueCheckpoint()
  }

  function checkpoint() {
    if (!isGameplay || pausedRef.current || saveRef.current.completed) return Promise.resolve()
    return commit({ ...saveRef.current, elapsedMs: takeElapsed() })
  }

  function moveDirection(direction: 'up' | 'down' | 'left' | 'right') {
    const current = saveRef.current
    if (disabled || current.completed) return
    const head = current.path[current.path.length - 1]
    if (head === undefined) return
    const row = Math.floor(head / content.width)
    const column = head % content.width
    const target = direction === 'up' ? (row > 0 ? head - content.width : undefined)
      : direction === 'down' ? (row + 1 < content.height ? head + content.width : undefined)
        : direction === 'left' ? (column > 0 ? head - 1 : undefined)
          : (column + 1 < content.width ? head + 1 : undefined)
    if (target !== undefined && playable.has(target)) step(target)
  }

  function dragCell(cell: number) {
    const current = saveRef.current
    if (disabled || current.completed) return
    const existing = current.path.indexOf(cell)
    if (existing >= 0) {
      if (existing === current.path.length - 2) step(cell)
      return
    }
    step(cell)
  }

  function tapCell(cell: number) {
    const current = saveRef.current
    if (disabled || current.completed) return
    if (current.path.includes(cell)) step(cell)
  }

  function step(cell: number) {
    const current = saveRef.current
    if (disabled || current.completed) return
    const outcome = zipStep(content, current.path, cell)
    if (outcome.issue) return
    if (outcome.path.length === current.path.length && !outcome.truncated) return
    const elapsedMs = takeElapsed()
    const completed = Boolean(outcome.completed)
    const nextSave: ZipSave = {
      ...current,
      path: outcome.path,
      elapsedMs,
      undos: current.undos + (outcome.truncated ? 1 : 0),
      completed,
      completedAt: completed ? Date.now() : undefined,
    }
    touched.current = true
    void commit(nextSave)
  }

  function undo() {
    const current = saveRef.current
    if (disabled || current.completed || current.path.length <= 1) return
    const elapsedMs = takeElapsed()
    touched.current = true
    void commit({ ...current, path: current.path.slice(0, -1), elapsedMs, undos: current.undos + 1 })
    boardRef.current?.focus({ preventScroll: true })
  }

  function resetInput() {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || current.completed || solvingRef.current) return
    const elapsedMs = takeElapsed()
    touched.current = true
    void commit({
      ...current, path: [content.checkpoints[0]!], elapsedMs, undos: current.undos + 1,
      completed: false, completedAt: undefined,
    })
    boardRef.current?.focus({ preventScroll: true })
  }

  function solutionPath() {
    if (solutionRef.current) return solutionRef.current
    const solved = zipCountSolutions(content, 1, 2_000_000)
    solutionRef.current = solved.solutions[0]
    return solutionRef.current
  }

  function autoSolve() {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || current.completed || solvingRef.current || !init.testMode) return
    const solution = solutionPath()
    if (!solution) {
      client.error('test_completion_failed', 'test_completion_unavailable')
      return
    }
    const elapsedMs = takeElapsed()
    touched.current = true
    void commit({
      ...current, path: solution, elapsedMs, completed: true, completedAt: Date.now(),
    })
    boardRef.current?.focus({ preventScroll: true })
  }

  function requestHint() {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || current.completed || !showHints) return
    const now = Date.now()
    if (zipHintCooldownRemaining(current, now) > 0) return
    const solution = solutionPath()
    if (!solution) return
    let prefix = 0
    while (prefix < current.path.length && prefix < solution.length &&
      current.path[prefix] === solution[prefix]) prefix += 1
    if (prefix >= solution.length) return
    const hints = (current.hints ?? 0) + 1
    const elapsedMs = takeElapsed()
    const until = now + hintCooldownMs
    const next: ZipSave = {
      ...current, elapsedMs, hints, hintCooldownUntil: until, hintCooldownPausedAt: undefined,
    }
    touched.current = true
    setHintNow(now)
    if (prefix < current.path.length) {
      // The line left the correct flow: return to the last correct cell.
      const path = solution.slice(0, Math.max(1, prefix))
      void commit({ ...next, path, completed: false, completedAt: undefined })
      boardRef.current?.focus({ preventScroll: true })
      return
    }
    const path = [...current.path, solution[prefix]!]
    const completed = path.length === solution.length
    void commit({ ...next, path, completed, completedAt: completed ? Date.now() : undefined })
    boardRef.current?.focus({ preventScroll: true })
  }

  function pauseGame() {
    if (!isGameplay || pausedRef.current || finished) return
    const now = Date.now()
    const elapsedMs = takeElapsed()
    const pausedSave = pauseZipHintCooldown({ ...saveRef.current, elapsedMs }, now)
    pausedRef.current = true
    setPaused(true)
    started.current = undefined
    saveRef.current = pausedSave
    setSave(pausedSave)
    setClockMs(elapsedMs)
    void queueCheckpoint()
  }

  function resumeGame() {
    if (!isGameplay || !pausedRef.current) return
    const now = Date.now()
    const resumed = resumeZipHintCooldown(saveRef.current, now)
    pausedRef.current = false
    setPaused(false)
    started.current = now
    saveRef.current = resumed
    setSave(resumed)
    setHintNow(now)
    void queueCheckpoint()
    if (!resumed.completed) {
      window.requestAnimationFrame(() => boardRef.current?.focus({ preventScroll: true }))
    }
  }

  function requestReset() {
    if (!isGameplay || pausedRef.current || finished || solvingRef.current) return
    client.controlRequest('reset')
  }

  function requestShare() {
    if (share) client.share({ kind: 'seed', code: share })
    else client.error('share_unavailable', 'share_unavailable')
  }

  async function requestNewGame() {
    if (!isGameplay || !init.allowNewGame || challengeMode || init.replay || level.pack || solvingRef.current) return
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
        case 'reset':
          resetInput()
          break
        case 'testComplete':
          autoSolve()
          break
        case 'requestShare':
          requestShare()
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
    if (!isGameplay || paused || finished) { setClockMs(save.elapsedMs); return }
    if (started.current === undefined) started.current = Date.now()
    const tick = () => {
      if (started.current === undefined) return
      setClockMs(Math.min(maxElapsedMs, saveRef.current.elapsedMs + Math.max(0, Date.now() - started.current)))
    }
    tick()
    const timer = window.setInterval(tick, 500)
    return () => window.clearInterval(timer)
  }, [isGameplay, paused, finished, save.elapsedMs])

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
      autoSolve: init.testMode && active && !paused && !solving,
      reset: init.capabilities.reset && active && !paused && !solving,
      share: (init.mode === 'gameplay' || init.mode === 'review') &&
        init.capabilities.seedSharing && Boolean(share),
      pauseResume: active && !solving,
    }, finished)
  }, [client, init, isGameplay, finished, paused, solving, share])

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
      if (key === 'r') {
        event.preventDefault()
        if (!pausedRef.current) requestReset()
      } else if (key === 'p') {
        event.preventDefault()
        if (isGameplay && !finished && !solvingRef.current)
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
    if (isGameplay && !initialSave.completed) {
      window.requestAnimationFrame(() => boardRef.current?.focus({ preventScroll: true }))
    }
    // The initial completed state is reported by the result effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => cleanup(), [])

  useEffect(() => {
    if (!isGameplay || !finished || reported.current) return
    reported.current = true
    void (async () => {
      await queueCheckpoint()
      if (disposed.current) return
      const final = saveRef.current
      client.result({
        title: t('Path complete!'),
        primary: final.elapsedMs,
        metrics: [
          ...(showHints ? [{ label: t('Hints'), value: final.hints ?? 0 }] : []),
          { label: t('Undos'), value: final.undos },
        ],
        celebrate: init.personalBest === undefined || final.elapsedMs < init.personalBest,
        ranked: true,
        ...(canPlayAgain ? { newGame: true } : {}),
      })
    })()
  }, [isGameplay, finished, showHints, init, canPlayAgain, client, t])

  const difficulty = zipTiers.includes(level.difficulty as ZipTier) ? level.difficulty as ZipTier : undefined
  const levelLabel = difficulty ? t(difficulty) : t(zipShapeTitles[zipShapeName(content)])
  const subtitle = [challengeMode ? t('Daily challenge') : t('Quick Play'), levelLabel].join(' · ')

  return <section className="cds cds-gameplay-page play-page zip-play" aria-labelledby="zip-title"
    data-finished={finished || undefined} data-paused={paused || undefined}>
    <GameplayHeader titleId="zip-title" title={t('Zip')} subtitle={subtitle}
      timeMs={showTimer ? clockMs : undefined} labels={init.platformLabels} locale={init.locale}/>
    <div className="zip-board-wrap">
      <ZipBoard boardRef={boardRef} content={content} path={save.path} onCell={step} onDragCell={dragCell}
        onTapCell={tapCell} onDirection={moveDirection} onUndo={undo} onReset={requestReset}
        label={t('Zip board')} disabled={disabled} translate={t}/>
    </div>
    {isGameplay && <div className="zip-controls">
      <button type="button" className="cds-button" onClick={undo} disabled={disabled || save.path.length <= 1}>
        <Undo2 size={17} aria-hidden="true"/> {t('Undo')}
      </button>
      {showHints && <button type="button" className={'cds-button zip-hint' + (hintCoolingDown ? ' is-charging' : '')}
        onClick={requestHint} disabled={disabled || hintCoolingDown} aria-label={t('Hint')}>
        {hintCoolingDown && <span key={save.hintCooldownUntil} className="zip-hint-fill"
          style={{ width: `${Math.round(hintProgress * 100)}%` }} aria-hidden="true"/>}
        <Lightbulb size={17} aria-hidden="true"/> <span className="zip-hint-label">{t('Hint')}</span>
      </button>}
    </div>}
    <p className="visually-hidden" aria-live="polite">
      {t('{filled} of {total} squares filled.', { filled: save.path.length, total: cells })}
    </p>
  </section>
})
