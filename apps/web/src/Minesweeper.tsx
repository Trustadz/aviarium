import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeft, Flag, Pause, Play, RotateCcw, Scan, WandSparkles } from 'lucide-react'
import {
  createMinesweeperAttempt, difficultyLabel as difficultyLabelFor, minesweeperSaveSchema,
  quickMinesweeper, quickPlayVersion,
} from '../../../packages/game-minesweeper/src/contracts.js'
import {
  applyMinesweeperMove, areaOf, clearedSafeCells, encodeMove, minesweeperTerminal,
  sortedCells,
} from '../../../packages/game-minesweeper/src/rules.js'
import type { MinesweeperState } from '../../../packages/game-minesweeper/src/rules.js'
import type {
  MinesweeperContent, MinesweeperLevel, MinesweeperSave,
} from '../../../packages/game-minesweeper/src/types.js'
import { autoSolveMinesweeper } from '../../../packages/game-minesweeper/src/difficulty.js'
import minesweeperCheer from './art/game-menu/mascots/minesweeper-cheer.png'
import minesweeperRecoil from './art/game-menu/mascots/minesweeper-recoil.png'
import { errorMessage } from './api.js'
import { CelebrationOverlay, type CelebrationAction } from './CelebrationOverlay.js'
import type { GamePlayerProps } from './game-web.js'
import { knownMessage, useT } from './i18n.js'
import type { Message } from './messages.js'
import { MinesweeperBoard, type MinesweeperView } from './MinesweeperBoard.js'
import { MinesweeperMinimap } from './MinesweeperMinimap.js'
import { randomId } from './random.js'
import { displayTime } from './SudokuMenu.js'
import './minesweeper.css'

interface Result {
  kind: 'won' | 'lost'
  elapsedMs: number
  cleared: number
  flags: number
  moves: number
}

function stateOf(save: MinesweeperSave): MinesweeperState {
  return {
    mines: new Set(save.mines), revealed: new Set(save.revealed), flags: new Set(save.flags),
    exploded: save.exploded, won: save.won, firstClick: save.firstClick,
  }
}

function resultOf(save: MinesweeperSave): Result | undefined {
  if (!save.won && save.lives !== 0) return undefined
  return {
    kind: save.won ? 'won' : 'lost', elapsedMs: save.elapsedMs,
    cleared: clearedSafeCells({ mines: new Set(save.mines), revealed: new Set(save.revealed) }),
    flags: save.flags.length, moves: save.moves.length,
  }
}

export default function Minesweeper({ session, level, persist, leave, finish, launch, leaderboard,
  challenge, standingsPanel, replay, reader, sync, seedShare, reset, testMode }: GamePlayerProps) {
  const t = useT()
  const gameLevel = level as MinesweeperLevel
  const content = gameLevel.content as MinesweeperContent
  const initial = useRef<MinesweeperSave | undefined>(undefined)
  if (!initial.current) {
    const parsed = minesweeperSaveSchema.safeParse(session.data)
    initial.current = parsed.success ? parsed.data : createMinesweeperAttempt(gameLevel)
  }
  const [save, setSave] = useState<MinesweeperSave>(initial.current)
  const [result, setResult] = useState<Result | undefined>(() => resultOf(initial.current!))
  const [viewBoard, setViewBoard] = useState(false)
  const [cursor, setCursor] = useState(0)
  const [flagMode, setFlagMode] = useState(false)
  const [fitSize, setFitSize] = useState(30)
  const [fitMode, setFitMode] = useState(false)
  const [lastAction, setLastAction] = useState<{ cell: number; nonce: number }>()
  const [paused, setPaused] = useState(() => typeof document !== 'undefined' && document.hidden)
  const [now, setNow] = useState(() => Date.now())
  const [problem, setProblem] = useState('')
  const [announcement, setAnnouncement] = useState('')
  const boardWrap = useRef<HTMLDivElement>(null)
  const saveRef = useRef(save)
  saveRef.current = save
  const persistRef = useRef(persist)
  persistRef.current = persist
  const started = useRef(Date.now())
  const elapsedBase = useRef(save.elapsedMs)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const writeVersion = useRef(0)
  const resultTimer = useRef<number | undefined>(undefined)

  const terminal = minesweeperTerminal({ won: save.won, exploded: save.exploded }) || save.lives === 0
  const terminalRef = useRef(terminal)
  terminalRef.current = terminal
  const timerRunning = save.firstClick !== null && !terminal && !paused
  const maxElapsed = 365 * 86_400_000
  const clock = Math.min(maxElapsed, elapsedBase.current +
    (timerRunning ? Math.max(0, now - started.current) : 0))
  const coarsePointer = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  // Follow the mobile-first pattern used by Antimine, Minesweeper X and
  // negfeed: keep cells finger-sized on wide boards, let the board be dragged,
  // and provide a Fit-board overview instead of shrinking every cell into a
  // narrow scroll strip. Easy boards still fit in one view.
  const comfortableCell = coarsePointer ? 38 : 32
  const needsPan = content.width > 10 && fitSize < comfortableCell - 2
  const cellSize = needsPan && !fitMode ? comfortableCell : fitSize
  const showOverview = needsPan && !fitMode
  const view: MinesweeperView = useMemo(() => ({
    mines: new Set(save.mines), revealed: new Set(save.revealed), flags: new Set(save.flags),
    exploded: save.exploded, won: save.won,
  }), [save])
  const canPlayAgain = Boolean(launch) && !challenge && !replay
  const difficultyLabel = knownMessage(t, difficultyLabelFor(gameLevel.difficulty) as Message)

  useLayoutEffect(() => {
    const wrap = boardWrap.current
    if (!wrap) return
    const update = () => {
      const bounds = wrap.getBoundingClientRect()
      const gap = 2, padding = 8
      const availableWidth = Math.max(120, bounds.width - 2)
      const availableHeight = Math.max(120, bounds.height - 2)
      const fit = Math.min(
        (availableWidth - padding - (content.width - 1) * gap) / content.width,
        (availableHeight - padding - (content.height - 1) * gap) / content.height,
      )
      const coarse = window.matchMedia('(pointer: coarse)').matches
      setFitSize(Math.max(coarse ? 22 : 16, Math.min(56, Math.floor(fit))))
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(wrap)
    return () => observer.disconnect()
  }, [content.width, content.height])

  const centered = useRef(false)
  useLayoutEffect(() => {
    if (!needsPan || fitMode) { centered.current = false; return }
    if (centered.current) return
    centered.current = true
    const wrap = boardWrap.current
    if (!wrap) return
    const frame = requestAnimationFrame(() => {
      wrap.scrollLeft = Math.max(0, (wrap.scrollWidth - wrap.clientWidth) / 2)
      wrap.scrollTop = Math.max(0, (wrap.scrollHeight - wrap.clientHeight) / 2)
    })
    return () => cancelAnimationFrame(frame)
  }, [needsPan, fitMode, cellSize])

  // Auto-pan toward the action when a large board is being explored, the way
  // Minesweeper X and negfeed follow the last reveal on mobile.
  useEffect(() => {
    if (!lastAction || !showOverview) return
    const wrap = boardWrap.current
    if (!wrap) return
    const frame = requestAnimationFrame(() => {
      const cell = wrap.querySelector<HTMLElement>('.ms-cell[data-cell="' + lastAction.cell + '"]')
      if (!cell) return
      const wrapRect = wrap.getBoundingClientRect()
      const rect = cell.getBoundingClientRect()
      const marginX = Math.min(48, wrap.clientWidth * .2)
      const marginY = Math.min(48, wrap.clientHeight * .2)
      const outside = rect.left < wrapRect.left + marginX || rect.right > wrapRect.right - marginX ||
        rect.top < wrapRect.top + marginY || rect.bottom > wrapRect.bottom - marginY
      if (!outside) return
      const behavior = window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth'
      wrap.scrollTo({
        left: wrap.scrollLeft + (rect.left - wrapRect.left) - wrap.clientWidth / 2 + rect.width / 2,
        top: wrap.scrollTop + (rect.top - wrapRect.top) - wrap.clientHeight / 2 + rect.height / 2,
        behavior,
      })
    })
    return () => cancelAnimationFrame(frame)
  }, [lastAction, showOverview])

  function jumpViewport(x: number, y: number) {
    const wrap = boardWrap.current
    if (!wrap) return
    wrap.scrollTo({
      left: Math.max(0, x * wrap.scrollWidth - wrap.clientWidth / 2),
      top: Math.max(0, y * wrap.scrollHeight - wrap.clientHeight / 2),
      behavior: 'auto',
    })
  }

  /** Fold the live segment into the monotonic elapsed base. */
  function elapsedNow() {
    const current = Date.now()
    if (saveRef.current.firstClick !== null && !terminalRef.current && !pausedRef.current) {
      elapsedBase.current = Math.min(maxElapsed,
        elapsedBase.current + Math.max(0, current - started.current))
    }
    started.current = current
    return elapsedBase.current
  }

  function commit(next: MinesweeperSave) {
    saveRef.current = next
    elapsedBase.current = next.elapsedMs
    setSave(next)
    setNow(Date.now())
    const version = ++writeVersion.current
    return persistRef.current(next).then(
      () => { if (version === writeVersion.current) setProblem('') },
      error => { if (version === writeVersion.current) setProblem(errorMessage(error)) },
    )
  }

  /**
   * Persist active time without re-rendering the board: only the elapsed clock
   * changes. The display reads a monotonic base plus the live segment, so a
   * checkpoint cannot move the header backwards. The platform's untouched-check
   * ignores a time-only change, so this is a checkpoint, not a new attempt; the
   * next move commits the same value as part of the save.
   */
  function checkpoint() {
    if (terminalRef.current || pausedRef.current) return
    if (saveRef.current.firstClick === null) { started.current = Date.now(); return }
    const elapsedMs = elapsedNow()
    const next = { ...saveRef.current, elapsedMs }
    saveRef.current = next
    elapsedBase.current = elapsedMs
    void persistRef.current(next).catch(() => undefined)
  }

  function pauseGame() {
    if (terminalRef.current || pausedRef.current) return
    const elapsedMs = saveRef.current.firstClick === null
      ? saveRef.current.elapsedMs : elapsedNow()
    const next = { ...saveRef.current, elapsedMs }
    saveRef.current = next
    elapsedBase.current = elapsedMs
    pausedRef.current = true
    setPaused(true)
    setNow(Date.now())
    void persistRef.current(next).catch(() => undefined)
  }

  function resumeGame() {
    if (terminalRef.current) return
    pausedRef.current = false
    started.current = Date.now()
    setPaused(false)
    setNow(Date.now())
  }

  useEffect(() => {
    if (!timerRunning) return
    setNow(Date.now())
    const interval = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(interval)
  }, [timerRunning])

  useEffect(() => {
    const hidden = () => { if (document.hidden) pauseGame() }
    const blur = () => pauseGame()
    document.addEventListener('visibilitychange', hidden)
    window.addEventListener('blur', blur)
    return () => {
      document.removeEventListener('visibilitychange', hidden)
      window.removeEventListener('blur', blur)
    }
    // pauseGame reads refs; the listener only pauses, never resumes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const interval = window.setInterval(checkpoint, 1000)
    return () => window.clearInterval(interval)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => {
    if (resultTimer.current) window.clearTimeout(resultTimer.current)
    if (!terminalRef.current) checkpoint()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const pagehide = () => { if (!terminalRef.current) checkpoint() }
    window.addEventListener('pagehide', pagehide)
    return () => window.removeEventListener('pagehide', pagehide)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function act(kind: 'reveal' | 'flag' | 'chord', cell: number) {
    const current = saveRef.current
    if (pausedRef.current ||
        minesweeperTerminal({ won: current.won, exploded: current.exploded }) || current.lives === 0) return
    const state = stateOf(current)
    let action = kind
    if (kind === 'reveal' && state.revealed.has(cell) && !state.flags.has(cell)) action = 'chord'
    let nextState: MinesweeperState
    try {
      nextState = applyMinesweeperMove(content, gameLevel.seed ?? gameLevel.id,
        gameLevel.generatorVersion ?? quickPlayVersion, current.difficulty, state, { kind: action, cell })
    } catch {
      return
    }
    const first = current.firstClick === null && action === 'reveal'
    if (first) {
      elapsedBase.current = Math.max(elapsedBase.current, current.elapsedMs)
      started.current = Date.now()
    }
    const elapsedMs = first ? current.elapsedMs
      : current.firstClick !== null ? elapsedNow() : current.elapsedMs
    const next: MinesweeperSave = {
      ...current,
      elapsedMs,
      completed: nextState.won,
      completedAt: nextState.won ? Date.now() : undefined,
      moves: [...current.moves, encodeMove(action, cell, areaOf(content))],
      firstClick: nextState.firstClick,
      mines: sortedCells(nextState.mines),
      revealed: sortedCells(nextState.revealed),
      flags: sortedCells(nextState.flags),
      exploded: nextState.exploded,
      won: nextState.won,
      ...(nextState.exploded !== null ? { lives: 0 as const } : {}),
    }
    setAnnouncement(nextState.won ? t('Board cleared!')
      : nextState.exploded !== null ? t('Mine hit!')
        : t('Row {row}, column {column}', { row: Math.floor(cell / content.width) + 1, column: cell % content.width + 1 }))
    void commit(next)
    setLastAction({ cell, nonce: Date.now() })
    const finishKind = nextState.won ? 'won' : nextState.exploded !== null ? 'lost' : undefined
    if (finishKind) {
      if (resultTimer.current) window.clearTimeout(resultTimer.current)
      resultTimer.current = window.setTimeout(() => {
        resultTimer.current = undefined
        setResult({
          kind: finishKind, elapsedMs, cleared: clearedSafeCells(nextState),
          flags: nextState.flags.size, moves: next.moves.length,
        })
      }, finishKind === 'lost' ? 320 : 220)
    }
  }

  function primary(cell: number) {
    const current = saveRef.current
    if (current.revealed.includes(cell)) {
      if (!current.flags.includes(cell)) act('chord', cell)
      return
    }
    act(flagMode ? 'flag' : 'reveal', cell)
  }

  function secondary(cell: number) {
    const current = saveRef.current
    if (current.revealed.includes(cell)) {
      if (!current.flags.includes(cell)) act('chord', cell)
      return
    }
    act('flag', cell)
  }

  function boardKey(event: KeyboardEvent<HTMLDivElement>, cell: number) {
    if (event.metaKey || event.ctrlKey || event.altKey) return
    const column = cell % content.width
    const row = Math.floor(cell / content.width)
    let next: number | undefined
    if (event.key === 'ArrowLeft') next = row * content.width + Math.max(0, column - 1)
    else if (event.key === 'ArrowRight') next = row * content.width + Math.min(content.width - 1, column + 1)
    else if (event.key === 'ArrowUp') next = Math.max(0, row - 1) * content.width + column
    else if (event.key === 'ArrowDown') next = Math.min(content.height - 1, row + 1) * content.width + column
    else if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault()
      primary(cell)
      return
    } else if (event.key === 'f' || event.key === 'F') {
      event.preventDefault()
      act('flag', cell)
      return
    } else if (event.key === 'c' || event.key === 'C') {
      event.preventDefault()
      if (saveRef.current.revealed.includes(cell)) act('chord', cell)
      return
    }
    if (next !== undefined) {
      event.preventDefault()
      setCursor(next)
    }
  }

  async function viewLeaderboard() {
    await sync?.().catch(() => undefined)
    leaderboard?.open()
  }

  function autoSolve() {
    const current = saveRef.current
    if (pausedRef.current ||
        minesweeperTerminal({ won: current.won, exploded: current.exploded }) || current.lives === 0) return
    const elapsedMs = current.firstClick !== null ? elapsedNow() : current.elapsedMs
    const solved = autoSolveMinesweeper(content, gameLevel.seed ?? gameLevel.id,
      gameLevel.generatorVersion ?? quickPlayVersion, current.difficulty, stateOf(current))
    if (!solved.state.won) return
    const next: MinesweeperSave = {
      ...current,
      elapsedMs,
      completed: true,
      completedAt: Date.now(),
      moves: [...current.moves, ...solved.moves],
      firstClick: solved.state.firstClick,
      mines: sortedCells(solved.state.mines),
      revealed: sortedCells(solved.state.revealed),
      flags: sortedCells(solved.state.flags),
      exploded: null,
      won: true,
    }
    void commit(next)
    setLastAction({ cell: solved.state.firstClick ?? 0, nonce: Date.now() })
    setResult({
      kind: 'won', elapsedMs, cleared: clearedSafeCells(solved.state),
      flags: solved.state.flags.size, moves: next.moves.length,
    })
  }

  function playAgain() {
    if (!launch) return
    void Promise.resolve(launch(quickMinesweeper(randomId(), save.difficulty, quickPlayVersion)))
      .catch((error: unknown) => setProblem(errorMessage(error)))
  }

  function backLabel() {
    return replay?.backLabel ?? t(challenge ? 'Back to challenges' : 'Back')
  }

  function leaveResult(label: string, onClick: () => void, kind: 'primary' | 'secondary' = 'secondary'): CelebrationAction {
    return { kind, label, onClick }
  }

  const actions: CelebrationAction[] = result ? [
    ...(canPlayAgain
      ? [leaveResult(t(result.kind === 'won' ? 'Play again' : 'Try again'), playAgain, 'primary')]
      : [leaveResult(t(challenge ? 'Back to challenges' : replay ? 'Back to challenge' : 'Back to menu'), finish ?? leave, 'primary')]),
    ...(canPlayAgain
      ? [leaveResult(t(challenge ? 'Back to challenges' : replay ? 'Back to challenge' : 'Back to menu'), finish ?? leave)]
      : []),
    ...(leaderboard ? [leaveResult(t('View leaderboard'), () => { void viewLeaderboard() })] : []),
    { kind: 'text' as const, label: t('Back to board'), onClick: () => { setResult(undefined); setViewBoard(true) } },
  ] : []

  const saveNote = problem
    ? t('Save failed. {detail}', { detail: knownMessage(t, problem) })
    : t('Saved')
  const won = result?.kind === 'won'

  return <section className="play-page minesweeper-play" aria-labelledby="minesweeper-title">
    <div className="game-navigation">
      <button className="text-button back" onClick={() => { if (!terminalRef.current) checkpoint(); leave() }}>
        <ArrowLeft size={17}/> {backLabel()}
      </button>
      <div className="game-nav-tools">
        {testMode && !terminal && !paused && <button className="text-button minesweeper-auto-solve" onClick={autoSolve}
          title={t('Test environment')} aria-label={t('Auto solve')}>
          <WandSparkles size={17} aria-hidden="true"/></button>}
        {seedShare}
        {!challenge && !replay && reset && <button className="text-button minesweeper-reset"
          aria-label={t('Reset')} title={t('Reset')} disabled={paused} onClick={() => reset()}>
          <RotateCcw size={17} aria-hidden="true"/>
          <span className="minesweeper-reset-label">{t('Reset')}</span></button>}
      </div>
    </div>
    <div className="minesweeper-heading">
      <div>
        <p className="eyebrow">{challenge ? t('Daily challenge') : difficultyLabel}</p>
        <h1 id="minesweeper-title">{t('Minesweeper')}</h1>
      </div>
      <div className="minesweeper-scores">
        <div><span>{t('Mines')}</span><strong>{content.mineCount - save.flags.length}</strong></div>
        <div><span>{t('Time')}</span><strong>{displayTime(clock)}</strong></div>
      </div>
    </div>
    <div ref={boardWrap} className="minesweeper-board-wrap">
      {paused ? <div className="pause-panel minesweeper-pause" role="status">
        <h2>{t('Game paused')}</h2>
        <button className="primary" onClick={resumeGame}><Play size={18} aria-hidden="true"/> {t('Resume game')}</button>
      </div> : <MinesweeperBoard content={content} view={view} cursor={cursor} cellSize={cellSize}
        label={t('Minesweeper board')} flagMode={flagMode} disabled={terminal} autoFocus
        onPrimary={primary} onSecondary={secondary} onCursor={setCursor} onKeyDown={boardKey}/>}
    </div>
    <div className="minesweeper-controls">
      <span className="minesweeper-board-meta">{content.width} × {content.height} · {content.mineCount} {t('mines')}</span>
      <div className="minesweeper-actions">
        <button type="button" className={'secondary minesweeper-flag-mode' + (flagMode ? ' is-active' : '')}
          aria-pressed={flagMode} disabled={paused} onClick={() => setFlagMode(value => !value)}>
          <Flag size={16} aria-hidden="true"/> {t('Flag mode')}
        </button>
        {needsPan && <button type="button" className={'secondary' + (fitMode ? ' is-active' : '')}
          aria-pressed={fitMode} aria-label={t('Fit board')} title={t('Fit board')} disabled={paused}
          onClick={() => setFitMode(value => !value)}>
          <Scan size={16} aria-hidden="true"/> {t('Fit')}
        </button>}
        {!challenge && !replay && !terminal && <button type="button" className="secondary" onClick={() => paused ? resumeGame() : pauseGame()}>
          {paused ? <Play size={16} aria-hidden="true"/> : <Pause size={16} aria-hidden="true"/>}
          {' '}{paused ? t('Resume') : t('Pause')}
        </button>}
        {showOverview && !paused && <MinesweeperMinimap content={content} view={view} wrapRef={boardWrap}
          sizeKey={cellSize} onJump={jumpViewport}/>}
      </div>
    </div>
    {problem && <p className="error" role="alert">{t('Save failed. {detail}', { detail: knownMessage(t, problem) })}</p>}
    <p className="visually-hidden" aria-live="polite">{announcement}</p>
    {!result && terminal && !viewBoard && <section className="panel minesweeper-finished" role="status">
      <h2>{save.won ? t('Board cleared!') : t('Mine hit!')}</h2>
      <p>{save.won
        ? t('Cleared in {time}.', { time: displayTime(save.elapsedMs) })
        : t('You cleared {cleared} of {safe} safe squares.', {
          cleared: clearedSafeCells({ mines: new Set(save.mines), revealed: new Set(save.revealed) }),
          safe: content.width * content.height - content.mineCount,
        })}</p>
      <div className="button-bar">
        {canPlayAgain && <button className="primary" onClick={playAgain}>{t(save.won ? 'Play again' : 'Try again')}</button>}
        <button className="secondary" onClick={finish ?? leave}>{t(challenge ? 'Back to challenges' : 'Back to menu')}</button>
        {leaderboard && save.won && <button className="secondary" onClick={() => { void viewLeaderboard() }}>{t('View leaderboard')}</button>}
      </div>
    </section>}
    {result && <CelebrationOverlay reader={reader}
      heading={won ? t('Board cleared!') : t('Mine hit!')}
      result={{
        primary: { label: t('Time'), value: displayTime(result.elapsedMs) },
        description: won ? undefined : t('You cleared {cleared} of {safe} safe squares.', {
          cleared: result.cleared, safe: content.width * content.height - content.mineCount,
        }),
        stats: [{ label: t('Difficulty'), value: difficultyLabel }],
        saveNote,
      }}
      actions={actions} celebrate={won}
      mascot={<img src={won ? minesweeperCheer : minesweeperRecoil} alt=""/>}
      onClose={() => setResult(undefined)}>
      {won ? standingsPanel : undefined}
    </CelebrationOverlay>}
  </section>
}
