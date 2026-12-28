import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState,
} from 'react'
import type { RuntimeClient, RuntimeCommandAction, RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { GameplayHeader } from '../../cartridge-design-system/src/index.js'
import { tapThreeTarget, type TapThreeSave } from '../src/contracts.js'
import { translator } from './helpers.js'

export interface RuntimeTapThreeHandle {
  command(action: RuntimeCommandAction): Promise<void>
  shutdown(): Promise<void>
}

interface RuntimeTapThreeProps {
  init: RuntimeInit
  client: RuntimeClient
  initialSave: TapThreeSave
  onMounted: () => void
}

const maxElapsedMs = 365 * 86_400_000

export const RuntimeTapThree = forwardRef<RuntimeTapThreeHandle, RuntimeTapThreeProps>(function RuntimeTapThree({
  init, client, initialSave, onMounted,
}, ref) {
  const isGameplay = init.mode === 'gameplay'
  const t = useCallback((message: string, values?: Record<string, string | number>) =>
    translator(init)(message, values), [init])
  const [save, setSave] = useState(initialSave)
  const saveRef = useRef(save)
  saveRef.current = save
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const [finished, setFinished] = useState(initialSave.completed)
  const finishedRef = useRef(finished)
  finishedRef.current = finished
  const started = useRef<number | undefined>(undefined)
  const touched = useRef(init.initialState !== undefined || initialSave.completed)
  const reported = useRef(false)
  const disposed = useRef(false)
  const checkpointChain = useRef<Promise<void>>(Promise.resolve())
  const buttonRef = useRef<HTMLButtonElement>(null)

  function takeElapsed() {
    const now = Date.now()
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || current.completed) return current.elapsedMs
    if (started.current === undefined) { started.current = now; return current.elapsedMs }
    const elapsedMs = Math.min(maxElapsedMs, current.elapsedMs + Math.max(0, now - started.current))
    started.current = now
    return elapsedMs
  }

  function queueCheckpoint(): Promise<void> {
    if (!isGameplay || disposed.current) return Promise.resolve()
    const current = saveRef.current
    if (!touched.current && !current.completed) return Promise.resolve()
    const data = { ...current }
    checkpointChain.current = checkpointChain.current.then(async () => {
      if (disposed.current) return
      const ack = await client.checkpoint({ data, completed: data.completed })
      if (!ack.ok && ack.error !== 'runtime_closed' && ack.error !== 'state_change_not_allowed')
        client.error('checkpoint_failed', ack.error ?? 'save_failed')
    }).catch(() => undefined)
    return checkpointChain.current
  }

  function commit(next: TapThreeSave) {
    saveRef.current = next
    setSave(next)
    if (next.completed) {
      setFinished(true)
      started.current = undefined
    }
    return queueCheckpoint()
  }

  function checkpoint() {
    if (!isGameplay || pausedRef.current || saveRef.current.completed) return Promise.resolve()
    return commit({ ...saveRef.current, elapsedMs: takeElapsed() })
  }

  function reportFinal(final: TapThreeSave) {
    if (!isGameplay || reported.current || disposed.current || !final.completed) return
    reported.current = true
    void (async () => {
      await checkpointChain.current
      if (disposed.current) return
      client.result({ primary: final.elapsedMs, celebrate: false, ranked: false })
    })()
  }

  function tap() {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || current.completed) return
    const elapsedMs = takeElapsed()
    const taps = Math.min(tapThreeTarget, current.taps + 1)
    const completed = taps === tapThreeTarget
    const next: TapThreeSave = {
      ...current,
      taps,
      elapsedMs,
      completed,
      ...(completed ? { completedAt: Date.now() } : {}),
    }
    touched.current = true
    void commit(next)
    if (completed) reportFinal(next)
  }

  function testComplete() {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || current.completed || !init.testMode) return
    const next: TapThreeSave = {
      ...current,
      taps: tapThreeTarget,
      elapsedMs: takeElapsed(),
      completed: true,
      completedAt: Date.now(),
    }
    touched.current = true
    void commit(next)
    reportFinal(next)
  }

  function pauseGame() {
    if (!isGameplay || pausedRef.current || finishedRef.current) return
    const next = { ...saveRef.current, elapsedMs: takeElapsed() }
    saveRef.current = next
    setSave(next)
    pausedRef.current = true
    setPaused(true)
    started.current = undefined
    void queueCheckpoint()
  }

  function resumeGame() {
    if (!isGameplay || !pausedRef.current) return
    pausedRef.current = false
    setPaused(false)
    started.current = Date.now()
    window.requestAnimationFrame(() => buttonRef.current?.focus({ preventScroll: true }))
  }

  function cleanup() {
    disposed.current = true
  }

  async function shutdown() {
    if (isGameplay && !disposed.current) {
      const current = saveRef.current
      if (!pausedRef.current && !current.completed)
        saveRef.current = { ...current, elapsedMs: takeElapsed() }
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
          testComplete()
          break
        case 'requestShare':
          client.error('share_unavailable', 'share_unavailable')
          break
        case 'newGame':
        case 'reset':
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
      autoSolve: init.testMode && active && !paused,
      reset: false,
      share: false,
      pauseResume: active,
    }, finished)
  }, [client, init.testMode, isGameplay, finished, paused])

  useEffect(() => {
    onMounted()
    if (isGameplay && saveRef.current.completed) reportFinal(saveRef.current)
    // The initial completed state is the only report not triggered by a tap.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => cleanup(), [])

  useEffect(() => {
    if (!isGameplay || initialSave.completed) return
    buttonRef.current?.focus({ preventScroll: true })
  }, [isGameplay, initialSave.completed])

  return <section className="cds cds-gameplay-page tap-three-play" aria-labelledby="tap-three-title"
    data-finished={finished || undefined}>
    <GameplayHeader titleId="tap-three-title" title={t('Tap Three')} labels={init.platformLabels} locale={init.locale}/>
    <div className="tap-three-body">
      <div className="tap-three-pips" aria-hidden="true">
        {Array.from({ length: tapThreeTarget }, (_, index) =>
          <span key={index} className="tap-three-pip" data-filled={index < save.taps || undefined}/>)}
      </div>
      <button ref={buttonRef} type="button" className="cds-button cds-button--primary tap-three-button"
        onClick={tap} disabled={!isGameplay || paused || finished}
        aria-label={t('Tap, {remaining} taps left', { remaining: tapThreeTarget - save.taps })}>
        {t('Tap')}
      </button>
    </div>
  </section>
})
