import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, RotateCcw, Trophy, Undo2 } from 'lucide-react'
import { quickZip, zipGeneratorVersion, type ZipLevel, type ZipSave } from '../../../packages/game-zip/src/contracts.js'
import { formatSeedCode } from '../../../packages/game-sdk/src/seed-code.js'
import {
  parseZipContent, zipCellCount, zipNextCheckpoint, zipPlayableSet, zipShapeName, zipShapeTitles,
  zipStep, zipTiers, type ZipStepIssue, type ZipTier,
} from '../../../packages/game-zip/src/rules.js'
import { errorMessage } from './api.js'
import { CelebrationOverlay, type CelebrationAction } from './CelebrationOverlay.js'
import type { GamePlayerProps } from './game-web.js'
import { knownMessage, useT } from './i18n.js'
import type { Message } from './messages.js'
import { displayTime } from './SudokuMenu.js'
import { randomId } from './random.js'
import { ZipBoard } from './ZipBoard.js'
import { pickPoolSeed, reportSeedPlayed } from './seed-pool.js'

interface ZipResult {
  elapsedMs: number
  undos: number
}

export default function Zip({ session, level, persist, leave, finish, launch, leaderboard, bestMs,
  challenge, standingsPanel, replay, reader, sync, seedShare }: GamePlayerProps) {
  const t = useT()
  const content = useMemo(() => parseZipContent((level as ZipLevel).content), [level])
  const cells = zipCellCount(content)
  const playable = useMemo(() => zipPlayableSet(content), [content])
  const [save, setSave] = useState<ZipSave>(() => {
    const data = session.data as ZipSave
    if (data.path.length) return data
    return { ...data, path: [content.checkpoints[0]!] }
  })
  const [clockMs, setClockMs] = useState(save.elapsedMs)
  const [feedback, setFeedback] = useState('')
  const [endCopied, setEndCopied] = useState(false)
  const endSeedCode = (() => {
    const zipLevel = level as ZipLevel
    const version = zipLevel.generatorVersion ?? zipGeneratorVersion
    if (!zipLevel.seed || version !== zipGeneratorVersion) return undefined
    return formatSeedCode({ game: 'zip', version, seed: zipLevel.seed, board: {}, options: {} })
  })()
  async function copyEndSeed() {
    if (!endSeedCode) return
    try {
      await navigator.clipboard.writeText(endSeedCode)
      setEndCopied(true)
    } catch {
      window.prompt(t('Copy seed'), endSeedCode)
    }
  }
  const [problem, setProblem] = useState('')
  const [result, setResult] = useState<ZipResult>()
  const boardRef = useRef<HTMLDivElement>(null)
  const saveRef = useRef(save)
  const persistRef = useRef(persist)
  persistRef.current = persist
  const started = useRef(Date.now())
  const writeVersion = useRef(0)
  saveRef.current = save

  const canPlayAgain = Boolean(launch) && !challenge && !replay
  const next = zipNextCheckpoint(content, save.path)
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

  function messageFor(issue: ZipStepIssue) {
    switch (issue) {
      case 'zip_move_start': return t('Start on 1.')
      case 'zip_move_wall': return t('A wall blocks that move.')
      case 'zip_move_checkpoint':
        return t('Visit {number} next.', { number: zipNextCheckpoint(content, saveRef.current.path) })
      case 'zip_move_finish': return t('The last number must be the final square.')
      default: return t('That square is not next to the end of the line.')
    }
  }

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
    if (outcome.issue) { setFeedback(messageFor(outcome.issue)); return }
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
    setFeedback('')
    void commit(nextSave)
    if (completed) {
      setResult({ elapsedMs, undos: nextSave.undos })
    }
  }

  function undo() {
    const current = saveRef.current
    if (current.completed || current.path.length <= 1) return
    const elapsedMs = takeElapsed()
    void commit({ ...current, path: current.path.slice(0, -1), elapsedMs, undos: current.undos + 1 })
    setFeedback(t('Stepped back to {count} squares.', { count: current.path.length - 1 }))
    boardRef.current?.focus()
  }

  function reset() {
    const current = saveRef.current
    if (current.completed) return
    const elapsedMs = takeElapsed()
    void commit({ ...current, path: [content.checkpoints[0]!], elapsedMs, undos: current.undos + 1,
      completed: false, completedAt: undefined })
    setFeedback(t('Path cleared.'))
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
      const seed = await pickPoolSeed('zip', tier, zipGeneratorVersion)
      if (seed) void reportSeedPlayed('zip', seed.seed, zipGeneratorVersion, tier, 'pregen')
      await launch(quickZip(seed?.seed ?? randomId(), tier))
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
    ...(endSeedCode ? [{ kind: 'secondary' as const, label: t(endCopied ? 'Copied' : 'Copy seed'), onClick: () => { void copyEndSeed() } }] : []),
  ]

  const finished = save.completed && !result

  return <section className="play-page zip-play" aria-labelledby="zip-title">
    <div className="game-navigation">
      <button className="text-button back" onClick={() => {
        if (!saveRef.current.completed) checkpoint()
        leave()
      }}><ArrowLeft size={17}/> {replay?.backLabel ?? t(challenge ? 'Back to challenges' : 'Back')}</button>
      <div className="game-nav-tools">
        {seedShare}
        {leaderboard && <button className="icon-button" aria-label={t('Leaderboard')} title={t('Leaderboard')}
          onClick={leaderboard.open}><Trophy size={18}/></button>}
      </div>
    </div>
    <div className="zip-heading">
      <div><p className="eyebrow">{challenge ? t('Daily challenge') : t('Quick Play')}</p><h1 id="zip-title">Zip</h1>
        <p className="muted zip-level-tier">{zipTiers.includes((level as ZipLevel).difficulty as ZipTier)
          ? t('{difficulty} · {shape}', {
              difficulty: t((level as ZipLevel).difficulty as ZipTier),
              shape: t(zipShapeTitles[zipShapeName(content)] as Message),
            })
          : t(zipShapeTitles[zipShapeName(content)] as Message)}</p></div>
      <div className="zip-stats">
        <div><span>{t('Time')}</span><strong>{displayTime(clockMs)}</strong></div>
        <div><span>{t('Squares')}</span><strong>{save.path.length}/{cells}</strong></div>
      </div>
    </div>
    <div className="zip-board-wrap">
      <ZipBoard boardRef={boardRef} content={content} path={save.path} onCell={step} onDragCell={dragCell}
        onTapCell={tapCell} onDirection={moveDirection} onUndo={undo} onReset={reset} label={t('Zip board')}
        disabled={complete}/>
      <p className="zip-hint">{feedback || (save.path.length <= 1
        ? t('Start on 1. Drag through every square.')
        : next <= content.checkpoints.length ? t('Next checkpoint {number}.', { number: next })
          : t('All checkpoints reached.'))}</p>
      {problem && <p className="error" role="alert">{t('Save failed. {detail}', { detail: knownMessage(t, problem) })}</p>}
      {finished && <section className="panel zip-finished" role="status">
        <h2>{t('Path complete!')}</h2>
        <p>{displayTime(save.elapsedMs)} · {t('{count, plural, one {# undo} other {# undos}}', { count: save.undos })}</p>
        <div className="button-bar">
          {canPlayAgain && <button className="primary" onClick={playAgain}>{t('Play again')}</button>}
          <button className="secondary" onClick={finish ?? leave}>{t(challenge ? 'Back to challenges' : 'Back to menu')}</button>
          {leaderboard && <button className="secondary" onClick={() => { void viewLeaderboard() }}>{t('View leaderboard')}</button>}
          {endSeedCode && <button className="secondary" onClick={() => { void copyEndSeed() }}>{t(endCopied ? 'Copied' : 'Copy seed')}</button>}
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
      <span className="zip-next">
        {next <= content.checkpoints.length
          ? t('Next {number}', { number: next })
          : t('Complete')}
      </span>
    </div>
    <p className="visually-hidden" aria-live="polite">
      {feedback || (save.path.length <= 1 ? t('Start on 1. Drag through every square.')
        : next <= content.checkpoints.length ? t('Next checkpoint {number}.', { number: next })
          : t('All checkpoints reached.'))}{' '}
      {t('{filled} of {total} squares filled.', { filled: save.path.length, total: cells })}
    </p>
    {result && <CelebrationOverlay reader={reader} theme="zip-theme"
      heading={t('Path complete!')}
      result={{
        elapsedMs: result.elapsedMs,
        bestMs,
        description: t('You filled every square with one line.'),
        stats: [
          { label: t('Squares'), value: String(cells) },
          { label: t('Checkpoints'), value: String(content.checkpoints.length) },
          { label: t('Undos'), value: String(result.undos) },
        ],
        saveNote: problem ? t('Save failed. {detail}', { detail: knownMessage(t, problem) }) : t('Saved'),
      }}
      actions={actions} celebrate={bestMs === undefined || result.elapsedMs < bestMs}
      onClose={() => setResult(undefined)}>{standingsPanel}</CelebrationOverlay>}
  </section>
}
