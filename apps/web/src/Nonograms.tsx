import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from 'react'
import { ArrowLeft, RotateCcw, Settings2, Timer, Undo2, WandSparkles } from 'lucide-react'
import { resetNonogramInput, type NonogramLevel, type NonogramPack, type NonogramSave } from '../../../packages/nonograms/src/contracts.js'
import { fillsFitClues, lineMatchesClues, matchesClues, solveByDeduction, type Cell } from '../../../packages/nonograms/src/puzzles.js'
import type { GamePlayerProps } from './game-web.js'
import { knownMessage, useT } from './i18n.js'
import { errorMessage } from './api.js'
import { displayTime } from './SudokuMenu.js'
import { effectiveChapterRules, packStopAt, packTheme, type PackChapter } from '../../../packages/game-sdk/src/packs.js'
import { CelebrationOverlay, type CelebrationAction } from './CelebrationOverlay.js'
import './nonograms.css'

export default function Nonograms({ level, pack, session, preferences: profilePreferences, leave, finish, persist, reset, openSettings, reader, bestMs, trial = false, testMode = false, leaderboard, challenge, standingsPanel, replay }:
GamePlayerProps & { trial?: boolean }) {
  const t = useT()
  const challengeMode = Boolean(challenge)
  const timerRule = challenge?.rules?.nonogramTimer
  const preferences = typeof timerRule === 'boolean'
    ? { ...profilePreferences, nonogramTimer: timerRule } : profilePreferences
  const [saved, setSaved] = useState(() => session.data as NonogramSave)
  const started = useRef(Date.now())
  const [problem, setProblem] = useState('')
  const puzzle = (level as NonogramLevel).content
  const previous = useRef(saved)
  const version = useRef(0)
  const [celebration, setCelebration] = useState<number>()
  const persistRef = useRef(persist)
  persistRef.current = persist
  const [display, setDisplay] = useState(saved.elapsedMs)
  const title = pack?.builtIn || level.source === 'Generated' ? knownMessage(t, level.title) : level.title
  const packLocation = pack && level.pack ? packStopAt(pack as NonogramPack, level.pack.stop) : undefined
  const packRules = packLocation ? effectiveChapterRules(packLocation.chapter, packLocation.chapterStop) : undefined
  const showTimer = packRules?.timeTrial || (preferences.nonogramTimer !== false && !reader)
  const chapter = packLocation?.chapter
  const chapterTitle = chapter ? (pack?.builtIn ? knownMessage(t, chapter.title) : chapter.title) : ''
  const packTitle = pack ? (pack.builtIn ? knownMessage(t, pack.data.title) : pack.data.title) : ''
  const packName = chapterTitle && chapterTitle !== packTitle ? packTitle + ' · ' + chapterTitle : packTitle

  function takeElapsed() {
    const now = Date.now()
    const elapsed = Math.min(365 * 86400_000,
      previous.current.elapsedMs + Math.max(0, now - started.current))
    started.current = now
    return elapsed
  }

  function commit(next: NonogramSave) {
    previous.current = next
    setSaved(next)
    setDisplay(next.elapsedMs)
    const attempt = ++version.current
    return persistRef.current(next).then(
      () => { if (attempt === version.current) setProblem('') },
      error => { if (attempt === version.current) setProblem(errorMessage(error)) },
    )
  }

  function onMove(board: Cell[], undo: Cell[][]) {
    const wasCompleted = previous.current.completed
    const completed = matchesClues(puzzle, board)
    const next: NonogramSave = { ...previous.current, board, undo, completed, elapsedMs: takeElapsed(),
      completedAt: completed ? Date.now() : undefined }
    if (completed && !wasCompleted) setCelebration(next.elapsedMs)
    void commit(next)
  }

  // Save the running clock when leaving the puzzle, as Sudoku does, so the
  // last few seconds are not lost between checkpoints.
  function exit() {
    if (!previous.current.completed) void commit({ ...previous.current, elapsedMs: takeElapsed() })
    leave()
  }

  /** Clear the marks only: keep the attempt, elapsed time and revisions. */
  function resetInput() {
    if (previous.current.completed) return
    void commit(resetNonogramInput({ ...previous.current, elapsedMs: takeElapsed() }))
  }

  useEffect(() => {
    if (saved.completed) return
    const tick = showTimer ? setInterval(() => {
      if (document.hidden || previous.current.completed) return
      setDisplay(Math.min(365 * 86400_000,
        previous.current.elapsedMs + Math.max(0, Date.now() - started.current)))
    }, 1000) : undefined
    const checkpoint = setInterval(() => {
      if (!document.hidden && !previous.current.completed)
        void commit({ ...previous.current, elapsedMs: takeElapsed() })
    }, 5000)
    function visibility() {
      // The clock records active play in every mode. Hiding the tab or leaving
      // the app pauses it, so time away never reaches the leaderboard.
      if (previous.current.completed) return
      if (!document.hidden) { started.current = Date.now(); return }
      void commit({ ...previous.current, elapsedMs: takeElapsed() })
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      if (tick) clearInterval(tick)
      clearInterval(checkpoint)
      document.removeEventListener('visibilitychange', visibility)
    }
  }, [saved.completed, showTimer])

  const celebrationStats = celebration !== undefined ? [
    { label: t('Grid size'), value: puzzle.rows.length + ' × ' + puzzle.columns.length },
    ...((level as NonogramLevel).difficulty ? [{ label: t('Difficulty'), value: t((level as NonogramLevel).difficulty!) }] : []),
    ...(pack && packLocation ? [{ label: t('Pack'), value: packName +
      ' · ' + t('Stop {stop} of {total}', { stop: packLocation.chapterStop, total: chapter?.puzzles.length ?? 0 }) }] : []),
  ] : []
  const celebrationActions: CelebrationAction[] = celebration !== undefined ? [
    { kind: 'primary', label: trial ? t('Back to editor') : replay?.backLabel ?? t(challengeMode ? 'Back to challenges' : pack ? 'Back to roadmap' : 'Choose another puzzle'), onClick: finish ?? leave },
    ...(trial || challengeMode ? [] : [{ kind: 'secondary' as const, label: t('Play again'), onClick: reset }]),
    ...(leaderboard ? [{ kind: 'secondary' as const, label: t('View leaderboard'), onClick: leaderboard.open }] : []),
    { kind: 'text', label: t('View solved puzzle'), onClick: () => setCelebration(undefined) },
  ] : []

  return <>
    <PuzzleBoard puzzle={puzzle} title={title} pack={pack as NonogramPack | undefined} chapter={chapter} packName={packName} testMode={testMode}
      leave={exit} finish={finish} reset={reset} resetInput={resetInput} openSettings={openSettings} committed={saved.board} undo={saved.undo}
      problem={problem} trial={trial} challengeMode={challengeMode} elapsedMs={display} showTimer={showTimer} hideClueConflicts={packRules?.hideClueConflicts} onMove={onMove} leaderboard={leaderboard} replay={replay}/>
    {celebration !== undefined && <CelebrationOverlay reader={reader}
      result={{ elapsedMs: celebration, bestMs: trial ? undefined : bestMs, stats: celebrationStats,
        saveNote: trial ? t('Test complete') : problem ? t('Save failed. {detail}', { detail: knownMessage(t, problem) }) : undefined,
        saveError: Boolean(problem) && !trial }}
      actions={celebrationActions} heading={challengeMode ? t('Daily challenge completed') : undefined}
      onClose={() => setCelebration(undefined)}>{standingsPanel}</CelebrationOverlay>}
  </>
}

function markValue(current: Cell, tool: Cell, value: Cell) {
  const protectedMark = tool !== 0 && current !== 0 && current !== tool
  return protectedMark ? current : value
}

function PuzzleBoard({ puzzle, title, pack, chapter, packName, leave, finish, reset, resetInput, openSettings, committed, undo, problem, trial, challengeMode = false, testMode, elapsedMs, showTimer, hideClueConflicts = false, onMove, leaderboard, replay }: {
  puzzle: NonogramLevel['content']
  title: string
  pack?: NonogramPack
  chapter?: PackChapter
  packName: string
  leave: () => void
  finish?: () => void
  reset: () => void
  resetInput: () => void
  openSettings?: () => void
  testMode: boolean
  committed: Cell[]
  undo: Cell[][]
  problem: string
  trial: boolean
  challengeMode?: boolean
  elapsedMs: number
  showTimer: boolean
  hideClueConflicts?: boolean
  onMove: (cells: Cell[], undo: Cell[][]) => void
  leaderboard?: { open: () => void }
  replay?: { label: string; backLabel?: string }
}) {
  const t = useT()
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  const maxRowClues = Math.max(...puzzle.rows.map(runs => runs.length))
  const maxColumnClues = Math.max(...puzzle.columns.map(runs => runs.length))
  // The clue font is half the cell size (see nonograms.css). These factors turn
  // that into the board width and height for the available container.
  const widthFactor = width + maxRowClues * 0.425 + 0.25
  const heightFactor = height + maxColumnClues * 0.575 + 0.15
  const [painted, setPainted] = useState<Cell[]>()
  const cells = painted ?? committed
  const rowConflicts = puzzle.rows.map((runs, row) =>
    !hideClueConflicts && !fillsFitClues(cells.slice(row * width, (row + 1) * width), runs))
  const columnConflicts = puzzle.columns.map((runs, column) =>
    !hideClueConflicts && !fillsFitClues(puzzle.rows.map((_, row) => cells[row * width + column]), runs))
  // A line is fulfilled when its filled runs match its clues, wherever those
  // squares sit. This is clue feedback, not a claim that the board is correct.
  const rowFulfilled = puzzle.rows.map((runs, row) =>
    lineMatchesClues(cells.slice(row * width, (row + 1) * width), runs))
  const columnFulfilled = puzzle.columns.map((runs, column) =>
    lineMatchesClues(puzzle.rows.map((_, row) => cells[row * width + column]), runs))
  const solved = matchesClues(puzzle, committed)
  const seconds = Math.floor(elapsedMs / 1000)
  const [mode, setMode] = useState<Cell>(1)
  const [focus, setFocus] = useState(0)
  const squares = useRef<(HTMLButtonElement | null)[]>([])

  const stroke = useRef<{
    id: number; tool: Cell; value: Cell; next: Cell[]; x: number; y: number; step: number
  } | null>(null)

  function startStroke(event: PointerEvent<HTMLDivElement>) {
    const cell = (event.target as HTMLElement).closest<HTMLButtonElement>('[data-cell]')
    if (solved || event.button !== 0 || !event.isPrimary || stroke.current || !cell) return
    const index = Number(cell.dataset.cell)
    const value = cells[index] === mode ? 0 : mode
    const next = [...cells]
    next[index] = markValue(cells[index], mode, value)
    const { width, height } = cell.getBoundingClientRect()
    stroke.current = { id: event.pointerId, tool: mode, value, next, x: event.clientX, y: event.clientY,
      step: Math.min(width, height) / 2 }
    cell.focus({ preventScroll: true })
    event.currentTarget.setPointerCapture(event.pointerId)
    setPainted(next)
  }

  function paint(event: PointerEvent<HTMLDivElement>) {
    const active = stroke.current
    if (!active || active.id !== event.pointerId) return
    const dx = event.clientX - active.x
    const dy = event.clientY - active.y
    const intervals = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(1, active.step)))
    let next = active.next
    // Sample between pointer events so a fast stroke still reaches intermediate squares.
    for (let step = 1; step <= intervals; step++) {
      const cell = document.elementFromPoint(active.x + dx * step / intervals, active.y + dy * step / intervals)
        ?.closest<HTMLButtonElement>('[data-cell]')
      if (!cell || !event.currentTarget.contains(cell)) continue
      const index = Number(cell.dataset.cell)
      const value = markValue(next[index], active.tool, active.value)
      if (next[index] === value) continue
      if (next === active.next) next = [...next]
      next[index] = value
    }
    active.x = event.clientX
    active.y = event.clientY
    if (active.next !== next) {
      active.next = next
      setPainted(next)
    }
  }

  function endStroke(event: PointerEvent<HTMLDivElement>) {
    if (event.type === 'pointerup') paint(event)
    const active = stroke.current
    if (!active || active.id !== event.pointerId) return
    stroke.current = null
    setPainted(undefined)
    if (active.next.some((value, index) => value !== committed[index])) {
      onMove(active.next, [...undo.slice(-99), committed])
    }
  }

  function move(index: number, mark: Cell) {
    const value = markValue(cells[index], mark, cells[index] === mark ? 0 : mark)
    if (solved || stroke.current || cells[index] === value) return
    const next = [...cells]
    next[index] = value
    onMove(next, [...undo.slice(-99), cells])
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const row = Math.floor(index / width)
    const column = index % width
    const directions: Record<string, number> = {
      ArrowUp: Math.max(0, row - 1) * width + column,
      ArrowDown: Math.min(height - 1, row + 1) * width + column,
      ArrowLeft: row * width + Math.max(0, column - 1),
      ArrowRight: row * width + Math.min(width - 1, column + 1),
    }
    if (Object.hasOwn(directions, event.key)) {
      event.preventDefault()
      squares.current[directions[event.key]]?.focus()
    } else if (['x', 'X', 'Delete', 'Backspace'].includes(event.key)) {
      event.preventDefault()
      move(index, event.key.toLowerCase() === 'x' ? 2 : 0)
    }
  }

  function autoSolve() {
    if (solved) return
    const target = solveByDeduction(puzzle)
    if (!target) return
    onMove([...target.cells], [...undo.slice(-99), committed])
  }
  const art = chapter?.background ?? chapter?.cover
  return <section className={pack ? 'play-page nonogram-play pack-play pack-' + (chapter?.theme ?? packTheme(pack)) : 'play-page nonogram-play'}
    aria-labelledby="nonogram-puzzle-title">
    {art && <img className="pack-play-art" src={art} alt=""/>}
    <div className="game-navigation">
      <button className="text-button back" onClick={leave}><ArrowLeft size={17}/> {trial ? t('Back to editor') : replay?.backLabel ?? t(challengeMode ? 'Back to challenges' : 'Back')}</button>
      <div className="game-nav-tools">
        {testMode && !solved && <button className="text-button" onClick={autoSolve} title={t('Test environment')}>
          <WandSparkles size={17}/> {t('Auto solve')}
        </button>}
        {openSettings && <button className="icon-button" title={t('Nonogram settings')} aria-label={t('Nonogram settings')} onClick={openSettings}><Settings2 size={18}/></button>}
      </div>
    </div>
    <div className="play-heading">
      <div><div className="eyebrow">{challengeMode ? t('Daily challenge') : pack ? packName : 'Nonograms'}</div><h1 id="nonogram-puzzle-title">{title}</h1></div>
      <div className="play-meta"><span className="badge">{height} × {width}</span>
        {showTimer && <span className="clock"><Timer size={17}/>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>}
      </div>
    </div>
    {replay && <p className="notice replay-notice" role="status">{replay.label}</p>}
    {problem && <p className="error" role="alert">{knownMessage(t, problem)}</p>}
    <div className="play-layout">
      <div className="board-wrap">
        <div className="nonogram-board" data-solved={solved} data-size={width} style={{
          '--columns': width,
          '--row-clues': maxRowClues,
          '--cell-width-factor': widthFactor,
          '--cell-height-factor': heightFactor,
          '--cell-width-share': 1 / (widthFactor * 1.02),
          '--cell-height-share': 1 / (heightFactor * 1.02),
          '--cell-cap': `${410 / widthFactor}px`,
        } as CSSProperties}>
          <div className="nonogram-column-clues" aria-hidden="true">
            {puzzle.columns.map((runs, column) => <div key={column} data-conflict={columnConflicts[column]} data-complete={columnFulfilled[column]}>{runs.map((run, index) => <span key={index}>{run}</span>)}</div>)}
          </div>
          <div className="nonogram-cells" role="group" aria-label={t('Puzzle grid')}
            onPointerDown={startStroke} onPointerMove={paint} onPointerUp={endStroke}
            onPointerCancel={endStroke} onLostPointerCapture={endStroke}>
            {puzzle.rows.map((runs, row) => <div className="nonogram-row" key={row} role="group"
              aria-label={t('Row {row}, clues {clues}', { row: row + 1, clues: runs.join(', ') })}>
              <div className="nonogram-row-clue" data-conflict={rowConflicts[row]} data-complete={rowFulfilled[row]} aria-hidden="true">{runs.join(' ')}</div>
              {puzzle.columns.map((columnRuns, column) => {
                const index = row * width + column
                const state = cells[index]
                return <button key={column} className="nonogram-cell"
                  ref={element => { squares.current[index] = element }}
                  type="button" tabIndex={focus === index ? 0 : -1} data-mark={state} data-cell={index}
                  aria-disabled={solved}
                  aria-description={[
                    rowConflicts[row] && t('Filled squares conflict with the row clues.'),
                    columnConflicts[column] && t('Filled squares conflict with the column clues.'),
                    rowFulfilled[row] && t('Row clues fulfilled.'),
                    columnFulfilled[column] && t('Column clues fulfilled.'),
                  ].filter(Boolean).join(' ') || undefined}
                  aria-label={t('Column {column}, clues {clues}, {mark}', {
                    column: column + 1, clues: columnRuns.join(', '),
                    mark: t(state === 1 ? 'filled' : state === 2 ? 'marked blank' : 'unmarked'),
                  })}
                  onFocus={() => setFocus(index)}
                  onClick={event => { if (event.detail === 0) move(index, mode) }}
                  onContextMenu={event => { event.preventDefault(); move(index, 2) }}
                  onKeyDown={event => keyboard(event, index)}>
                  {state === 2 && !solved && <span aria-hidden="true">×</span>}
                </button>
              })}
            </div>)}
          </div>
        </div>
      </div>
      <div className="play-controls">
        {solved && <section className="panel success" role="status">
          <h2>{t(challengeMode ? 'Daily challenge completed' : 'Puzzle solved')}</h2>
          {!trial && <div className="leaderboard-result">
            <strong>{displayTime(elapsedMs)}</strong>
            <span>{t(problem ? 'Save failed' : 'Saved')}</span>
          </div>}
          <button className="primary" onClick={finish ?? leave}>{t(trial ? 'Back to editor' : challengeMode ? 'Back to challenges' : pack ? 'Back to roadmap' : 'Choose another puzzle')}</button>
          {!trial && leaderboard && <button className="secondary" onClick={leaderboard.open}>{t('View leaderboard')}</button>}
        </section>}
        <div className="tools nonogram-tools" role="group" aria-label={t('Mark squares')}>
          {([['Fill', '■', 1], ['Mark blank', '×', 2], ['Erase', '□', 0]] as const).map(([label, symbol, mark]) =>
            <button key={mark} aria-pressed={mode === mark} disabled={solved} onClick={() => setMode(mark)}>
              <span aria-hidden="true">{symbol}</span> {t(label)}
            </button>)}
          <button disabled={solved || !undo.length} onClick={() => onMove(undo[undo.length - 1], undo.slice(0, -1))}><Undo2 size={18}/> {t('Undo')}</button>
        </div>
        {!trial && !solved && <button className="text-button" onClick={() => {
          if (confirm(t('Reset the board? Your board clears, the game stays saved, and the timer keeps running.'))) resetInput()
        }}><RotateCcw size={16}/> {t('Reset puzzle')}</button>}
      </div>
    </div>
  </section>
}
