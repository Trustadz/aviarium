import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, Lightbulb, RotateCcw, Trophy, Undo2, WandSparkles } from 'lucide-react'
import { zipGeneratorVersion, type ZipLevel, type ZipSave } from '../../../packages/game-zip/src/contracts.js'
import {
  parseZipContent, zipCellCount, zipPlayableSet, zipShapeName, zipShapeTitles,
  zipStep, zipTiers, type ZipTier,
} from '../../../packages/game-zip/src/rules.js'
import { zipCountSolutions } from '../../../packages/game-zip/src/graph.js'
import { errorMessage } from './api.js'
import { CelebrationOverlay, type CelebrationAction } from './CelebrationOverlay.js'
import type { GamePlayerProps } from './game-web.js'
import { knownMessage, useT } from './i18n.js'
import type { Message } from './messages.js'
import { displayTime } from './SudokuMenu.js'
import { ZipBoard } from './ZipBoard.js'
import { pickPoolSeed, reportSeedPlayed } from './seed-pool.js'
import { clientZipForTier, poolZipLevel, zipPoolMinimum } from './zip-client.js'

interface ZipResult {
  elapsedMs: number
  undos: number
  hints: number
}

export default function Zip({ session, level, persist, leave, finish, launch, leaderboard, bestMs,
  challenge, standingsPanel, replay, reader, sync, seedShare, testMode = false }: GamePlayerProps) {
  const t = useT()
  const content = useMemo(() => parseZipContent((level as ZipLevel).content), [level])
  const cells = zipCellCount(content)
  const playable = useMemo(() => zipPlayableSet(content), [content])
  const [save, setSave] = useState<ZipSave>(() => {
    const data = session.data as ZipSave
    // Saves written before hints existed have no field.
    const hints = typeof data.hints === 'number' ? data.hints : 0
    if (data.path.length) return { ...data, hints }
    return { ...data, path: [content.checkpoints[0]!], hints }
  })
  const [clockMs, setClockMs] = useState(save.elapsedMs)
  const [problem, setProblem] = useState('')
  const [result, setResult] = useState<ZipResult>()
  const [hintReadyAt, setHintReadyAt] = useState(0)
  const [now, setNow] = useState(() => Date.now())
  const hintCharging = hintReadyAt > now
  const hintProgress = hintCharging
    ? Math.min(1, Math.max(0, 1 - (hintReadyAt - now) / 7000)) : 1
  const boardRef = useRef<HTMLDivElement>(null)
  const saveRef = useRef(save)
  const persistRef = useRef(persist)
  persistRef.current = persist
  const started = useRef(Date.now())
  const writeVersion = useRef(0)
  const solutionRef = useRef<number[] | undefined>(undefined)
  const hintLock = useRef(0)
  saveRef.current = save

  const canPlayAgain = Boolean(launch) && !challenge && !replay
  const complete = save.completed

  function takeElapsed() {
    const now = Date.now()
    const elapsed = Math.min(365 * 86_400_000, saveRef.current.elapsedMs + Math.max(0, now - started.current))
    started.current = now
    return elapsed
  }

  function commit(nextSave: ZipSave) {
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
    if (saveRef.current.completed) return
    void commit({ ...saveRef.current, elapsedMs: takeElapsed() })
  }

  useEffect(() => {
    boardRef.current?.focus()
  }, [])

  useEffect(() => {
    if (hintReadyAt <= Date.now()) return
    const tick = () => {
      const value = Date.now()
      setNow(value)
      if (value >= hintReadyAt) window.clearInterval(timer)
    }
    const timer = window.setInterval(tick, 100)
    return () => window.clearInterval(timer)
  }, [hintReadyAt])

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
    // checkpoint reads refs; the effect only needs to follow completion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save.completed])

  useEffect(() => {
    if (save.completed) {
      setClockMs(save.elapsedMs)
      return
    }
    const tick = () => setClockMs(Math.min(365 * 86_400_000,
      saveRef.current.elapsedMs + Math.max(0, Date.now() - started.current)))
    tick()
    const timer = window.setInterval(tick, 500)
    return () => window.clearInterval(timer)
  }, [save.completed, save.elapsedMs])

  function moveDirection(direction: 'up' | 'down' | 'left' | 'right') {
    const current = saveRef.current
    if (current.completed) return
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
    if (current.completed) return
    const existing = current.path.indexOf(cell)
    if (existing >= 0) {
      if (existing === current.path.length - 2) step(cell)
      return
    }
    step(cell)
  }

  function tapCell(cell: number) {
    const current = saveRef.current
    if (current.completed) return
    if (current.path.includes(cell)) step(cell)
  }

  function step(cell: number) {
    const current = saveRef.current
    if (current.completed) return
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
    void commit(nextSave)
    if (completed) {
      setResult({ elapsedMs, undos: nextSave.undos, hints: nextSave.hints })
    }
  }

  function undo() {
    const current = saveRef.current
    if (current.completed || current.path.length <= 1) return
    const elapsedMs = takeElapsed()
    void commit({ ...current, path: current.path.slice(0, -1), elapsedMs, undos: current.undos + 1 })
    boardRef.current?.focus()
  }

  function reset() {
    const current = saveRef.current
    if (current.completed) return
    const elapsedMs = takeElapsed()
    void commit({ ...current, path: [content.checkpoints[0]!], elapsedMs, undos: current.undos + 1,
      completed: false, completedAt: undefined })
    boardRef.current?.focus()
  }

  function solutionPath() {
    if (solutionRef.current) return solutionRef.current
    const solved = zipCountSolutions(content, 1, 2_000_000)
    solutionRef.current = solved.solutions[0]
    return solutionRef.current
  }

  function autoSolve() {
    const current = saveRef.current
    if (current.completed) return
    const solution = solutionPath()
    if (!solution) {
      console.warn('[zip] auto_solve_failed', { level: level.id })
      return
    }
    const elapsedMs = takeElapsed()
    void commit({ ...current, path: solution, elapsedMs, completed: false, completedAt: undefined })
    boardRef.current?.focus()
  }

  function hint() {
    const current = saveRef.current
    if (current.completed || Date.now() < hintLock.current) return
    const solution = solutionPath()
    if (!solution) return
    let prefix = 0
    while (prefix < current.path.length && prefix < solution.length &&
      current.path[prefix] === solution[prefix]) prefix += 1
    if (prefix >= solution.length) return
    const hints = (current.hints ?? 0) + 1
    const elapsedMs = takeElapsed()
    hintLock.current = Date.now() + 7000
    setHintReadyAt(hintLock.current)
    setNow(Date.now())

    if (prefix < current.path.length) {
      // The line left the correct flow: return to the last correct cell.
      const path = solution.slice(0, Math.max(1, prefix))
      void commit({ ...current, path, elapsedMs, hints, completed: false, completedAt: undefined })
      boardRef.current?.focus()
      return
    }
    const path = [...current.path, solution[prefix]]
    const completed = path.length === solution.length
    void commit({ ...current, path, elapsedMs, hints, completed,
      completedAt: completed ? Date.now() : undefined })
    if (completed) setResult({ elapsedMs, undos: current.undos, hints })
    boardRef.current?.focus()
  }

  async function viewLeaderboard() {
    await sync?.().catch(() => undefined)
    leaderboard?.open()
  }

  async function playAgain() {
    if (!launch) return
    const tier = zipTiers.includes((level as ZipLevel).difficulty as ZipTier)
      ? (level as ZipLevel).difficulty as ZipTier : 'Medium'
    try {
      const seed = await pickPoolSeed('zip', tier, zipGeneratorVersion, zipPoolMinimum(tier))
      if (seed) {
        void reportSeedPlayed('zip', seed.seed, zipGeneratorVersion, tier, 'pregen')
        await launch(await poolZipLevel(seed, tier, zipGeneratorVersion))
        return
      }
      const local = clientZipForTier(tier)
      if (!local) throw new Error(t("We couldn't prepare a puzzle. Try again."))
      await launch(local)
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
    { kind: 'secondary' as const, label: t('View board'), onClick: () => setResult(undefined) },
  ]

  const finished = save.completed && !result

  return <section className="play-page zip-play" aria-labelledby="zip-title">
    <div className="game-navigation">
      <button className="text-button back" onClick={() => {
        if (!saveRef.current.completed) checkpoint()
        leave()
      }}><ArrowLeft size={17}/> {replay?.backLabel ?? t(challenge ? 'Back to challenges' : 'Back')}</button>
      <div className="game-nav-tools">
        {testMode && !save.completed && <button className="text-button" onClick={autoSolve}
          title={t('Auto solve')} aria-label={t('Auto solve')}><WandSparkles size={17} aria-hidden="true"/></button>}
        {seedShare}
        {leaderboard && <button className="icon-button" aria-label={t('Leaderboard')} title={t('Leaderboard')}
          onClick={leaderboard.open}><Trophy size={18}/></button>}
      </div>
    </div>
    <div className="zip-heading">
      <div><p className="eyebrow">{challenge ? t('Daily challenge') : t('Quick Play')}</p><h1 id="zip-title">Zip</h1>
        <p className="muted zip-level-tier">{zipTiers.includes((level as ZipLevel).difficulty as ZipTier)
          ? t((level as ZipLevel).difficulty as ZipTier)
          : t(zipShapeTitles[zipShapeName(content)] as Message)}</p></div>
      <div className="zip-stats">
        <div><span>{t('Time')}</span><strong>{displayTime(clockMs)}</strong></div>
        <div><span>{t('Hints')}</span><strong>{save.hints}</strong></div>
      </div>
    </div>
    <div className="zip-board-wrap">
      <ZipBoard boardRef={boardRef} content={content} path={save.path} onCell={step} onDragCell={dragCell}
        onTapCell={tapCell} onDirection={moveDirection} onUndo={undo} onReset={reset} label={t('Zip board')}
        disabled={complete}/>
      {problem && <p className="error" role="alert">{t('Save failed. {detail}', { detail: knownMessage(t, problem) })}</p>}
      {finished && <section className="panel zip-finished" role="status">
        <h2>{t('Path complete!')}</h2>
        <p>{displayTime(save.elapsedMs)} · {t('{count, plural, one {# undo} other {# undos}}', { count: save.undos })} · {t('{count, plural, one {# hint} other {# hints}}', { count: save.hints })}</p>
        <div className="button-bar">
          {canPlayAgain && <button className="primary" onClick={playAgain}>{t('Play again')}</button>}
          <button className="secondary" onClick={finish ?? leave}>{t(challenge ? 'Back to challenges' : 'Back to menu')}</button>
          {leaderboard && <button className="secondary" onClick={() => { void viewLeaderboard() }}>{t('View leaderboard')}</button>}
        </div>
      </section>}
    </div>
    <div className="zip-controls">
      <button type="button" className="secondary" onClick={undo} disabled={save.path.length <= 1 || complete}>
        <Undo2 size={17} aria-hidden="true"/> {t('Undo')}
      </button>
      <button type="button" className="secondary" onClick={reset} disabled={complete}>
        <RotateCcw size={17} aria-hidden="true"/> {t('Reset')}
      </button>
      <button type="button" className={'secondary zip-hint' + (hintCharging ? ' is-charging' : '')}
        onClick={hint} disabled={complete || hintCharging}>
        {hintCharging && <span className="zip-hint-fill"
          style={{ width: `${Math.round(hintProgress * 100)}%` }} aria-hidden="true"/>}
        <Lightbulb size={17} aria-hidden="true"/> <span className="zip-hint-label">{t('Hint')}</span>
      </button>
    </div>
    <p className="visually-hidden" aria-live="polite">
      {t('{filled} of {total} squares filled.', { filled: save.path.length, total: cells })}
    </p>
    {result && <CelebrationOverlay reader={reader} theme="zip-theme"
      heading={t('Path complete!')}
      result={{
        elapsedMs: result.elapsedMs,
        bestMs,
        stats: [
          { label: t('Hints'), value: String(result.hints) },
          { label: t('Undos'), value: String(result.undos) },
        ],
        saveNote: problem ? t('Save failed. {detail}', { detail: knownMessage(t, problem) }) : t('Saved'),
      }}
      actions={actions} celebrate={bestMs === undefined || result.elapsedMs < bestMs}
      onClose={() => setResult(undefined)}>{standingsPanel}</CelebrationOverlay>}
  </section>
}
