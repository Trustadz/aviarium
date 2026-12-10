import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { ArrowLeft, Lightbulb, RotateCcw, Settings2, Timer, Undo2, WandSparkles } from 'lucide-react'
import {
  challengePreferences, hintCooldownMs, hintCooldownRemaining, resetNonogramInput,
  type NonogramLevel, type NonogramPack, type NonogramSave,
} from '../../../packages/nonograms/src/contracts.js'
import {
  fillsFitClues, findHint, isColorPuzzle, lineFitsColorClues, lineMatchesClues, lineMatchesColorClues, matchesPuzzle, solvePuzzle,
  type Cell, type Mark, type Puzzle, type PuzzleContent,
} from '../../../packages/nonograms/src/puzzles.js'
import type { PixelColor } from '../../../packages/nonograms/src/colors.js'
import type { GamePlayerProps } from './game-web.js'
import { knownMessage, useT } from './i18n.js'
import { errorMessage } from './api.js'
import { displayTime } from './SudokuMenu.js'
import { effectiveChapterRules, packStopAt, packTheme, type PackChapter } from '../../../packages/game-sdk/src/packs.js'
import { CelebrationOverlay, type CelebrationAction } from './CelebrationOverlay.js'
import { markValue, useNonogramStroke } from './nonogram-stroke.js'
import {
  HintCooldownBar, NonogramHintDrawer, useHintCooldown, type NonogramHintView,
} from './NonogramHintDrawer.js'
import { colorName } from './nonogram-color.js'
import './nonograms.css'

export default function Nonograms({ level, pack, session, preferences: profilePreferences, leave, finish, persist, reset, openSettings, seedShare, reader, bestMs, trial = false, testMode = false, leaderboard, challenge, standingsPanel, replay }:
GamePlayerProps & { trial?: boolean }) {
  const t = useT()
  const challengeMode = Boolean(challenge)
  const preferences = { ...profilePreferences, ...challengePreferences(challenge?.rules) }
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
  const showHints = preferences.nonogramHints !== false && packRules?.hints !== false
  const chapter = packLocation?.chapter
  const chapterTitle = chapter ? (pack?.builtIn ? knownMessage(t, chapter.title) : chapter.title) : ''
  const packTitle = pack ? (pack.builtIn ? knownMessage(t, pack.data.title) : pack.data.title) : ''
  const packName = chapterTitle && chapterTitle !== packTitle ? packTitle + ' · ' + chapterTitle : packTitle
  const [hint, setHint] = useState<NonogramHintView>()
  const [hintOpen, setHintOpen] = useState(false)
  const hintTimer = useRef<ReturnType<typeof setTimeout>>(undefined)

  useEffect(() => () => clearTimeout(hintTimer.current), [])

  /** Show a new hint. The count is shown with the result but never ranked. */
  function showHint(next: NonogramHintView) {
    clearTimeout(hintTimer.current)
    setHint(next)
    setHintOpen(true)
  }

  /** Animate the panel out, then drop the board highlight and the hint text. */
  function dismissHint() {
    setHintOpen(false)
    clearTimeout(hintTimer.current)
    hintTimer.current = setTimeout(() => setHint(undefined), 220)
  }

  /** Drop a hint immediately when the board changes underneath it. */
  function clearHint() {
    clearTimeout(hintTimer.current)
    setHintOpen(false)
    setHint(undefined)
  }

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

  function onMove(board: Mark[], undo: Mark[][]) {
    const wasCompleted = previous.current.completed
    const completed = matchesPuzzle(puzzle, board)
    const common = { ...previous.current, completed, elapsedMs: takeElapsed(),
      completedAt: completed ? Date.now() : undefined }
    const next: NonogramSave = previous.current.format === 1
      ? { ...common, format: 1, board: board as Cell[], undo: undo as Cell[][] }
      : { ...common, format: 2, board, undo }
    if (completed && !wasCompleted) setCelebration(next.elapsedMs)
    void commit(next)
  }

  // Save the running clock when leaving the puzzle, as Sudoku does, so the
  // last few seconds are not lost between checkpoints.
  function exit() {
    if (!previous.current.completed) void commit({ ...previous.current, elapsedMs: takeElapsed() })
    leave()
  }

  /** Clear the marks only: keep the attempt, elapsed time, hints and revisions. */
  function resetInput() {
    if (previous.current.completed) return
    clearHint()
    void commit(resetNonogramInput({ ...previous.current, elapsedMs: takeElapsed() }))
  }

  /** Request a fresh line deduction. A successful hint starts the cooldown. */
  function requestHint() {
    if (previous.current.completed) return
    if (hint) {
      clearTimeout(hintTimer.current)
      setHintOpen(true)
      return
    }
    if (hintCooldownRemaining(previous.current) > 0) return
    const result = findHint(puzzle, previous.current.board)
    if (result.kind === 'none') {
      showHint({ kind: 'none' })
      return
    }
    if (result.kind === 'conflict') {
      showHint({ kind: 'conflict', conflict: result.conflict })
      return
    }
    showHint({ kind: 'deduction', deduction: result.deduction, stage: 1 })
    void commit({ ...previous.current, elapsedMs: takeElapsed(),
      hintsUsed: (previous.current.hintsUsed ?? 0) + 1,
      hintCooldownUntil: Date.now() + hintCooldownMs })
  }

  /** Reveal the next hint stage, which is also gated by and resets the cooldown. */
  function advanceHint() {
    if (hint?.kind !== 'deduction' || hint.stage >= 3) return
    if (hintCooldownRemaining(previous.current) > 0) return
    setHint({ ...hint, stage: (hint.stage + 1) as 2 | 3 })
    void commit({ ...previous.current, elapsedMs: takeElapsed(),
      hintCooldownUntil: Date.now() + hintCooldownMs })
  }

  /** Apply the single square the final hint stage reveals. */
  function applyHint() {
    if (hint?.kind !== 'deduction' || hint.stage !== 3) return
    const target = hint.deduction.forced[0]
    const board = [...previous.current.board]
    if (board[target.index] === target.value) return
    board[target.index] = target.value
    onMove(board, [...previous.current.undo.slice(-99), previous.current.board])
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

  const hintsUsed = saved.hintsUsed ?? 0
  const celebrationStats = celebration !== undefined ? [
    { label: t('Grid size'), value: puzzle.rows.length + ' × ' + puzzle.columns.length },
    ...(isColorPuzzle(puzzle) ? [{ label: t('Colors'), value: String(puzzle.colors.length) }] : []),
    ...((level as NonogramLevel).difficulty ? [{ label: t('Difficulty'), value: t((level as NonogramLevel).difficulty!) }] : []),
    ...(pack && packLocation ? [{ label: t('Pack'), value: packName +
      ' · ' + t('Stop {stop} of {total}', { stop: packLocation.chapterStop, total: chapter?.puzzles.length ?? 0 }) }] : []),
    ...(showHints ? [{ label: t('Hints used'), value: hintsUsed === 0 ? t('None') : String(hintsUsed) }] : []),
  ] : []
  const celebrationActions: CelebrationAction[] = celebration !== undefined ? [
    { kind: 'primary', label: trial ? t('Back to editor') : replay?.backLabel ?? t(challengeMode ? 'Back to challenges' : pack ? 'Back to roadmap' : 'Choose another puzzle'), onClick: finish ?? leave },
    ...(trial || challengeMode ? [] : [{ kind: 'secondary' as const, label: t('Play again'), onClick: reset }]),
    ...(leaderboard ? [{ kind: 'secondary' as const, label: t('View leaderboard'), onClick: leaderboard.open }] : []),
    { kind: 'text', label: t('View solved puzzle'), onClick: () => setCelebration(undefined) },
  ] : []

  return <>
    <PuzzleBoard puzzle={puzzle} title={title} pack={pack as NonogramPack | undefined} chapter={chapter} testMode={testMode}
      leave={exit} finish={finish} reset={reset} resetInput={resetInput} openSettings={openSettings} seedShare={seedShare} committed={saved.board} undo={saved.undo}
      problem={problem} trial={trial} challengeMode={challengeMode} elapsedMs={display} showTimer={showTimer}
      hideClueConflicts={packRules?.hideClueConflicts} onMove={onMove} leaderboard={leaderboard} replay={replay}
      showHints={showHints} hint={hint} hintOpen={hintOpen} hintsUsed={hintsUsed} hintCooldownUntil={saved.hintCooldownUntil}
      requestHint={requestHint} dismissHint={dismissHint} advanceHint={advanceHint} applyHint={applyHint} reader={reader}/>
    {celebration !== undefined && <CelebrationOverlay reader={reader}
      result={{ elapsedMs: celebration, bestMs: trial ? undefined : bestMs, stats: celebrationStats,
        saveNote: trial ? t('Test complete') : problem ? t('Save failed. {detail}', { detail: knownMessage(t, problem) }) : undefined,
        saveError: Boolean(problem) && !trial }}
      actions={celebrationActions} heading={challengeMode ? t('Daily challenge completed') : undefined}
      onClose={() => setCelebration(undefined)}>{standingsPanel}</CelebrationOverlay>}
  </>
}


type DisplayRun = { length: number; color?: PixelColor }

function displayRuns(puzzle: PuzzleContent): DisplayRun[][] {
  return isColorPuzzle(puzzle)
    ? puzzle.rows
    : (puzzle as Puzzle).rows.map(runs => runs.map(length => ({ length })))
}

function clueText(t: ReturnType<typeof useT>, runs: readonly DisplayRun[]) {
  return runs.length
    ? runs.map(run => run.color ? colorName(t, run.color) + ' ' + run.length : String(run.length)).join(', ')
    : '0'
}

function Clue({ runs, colorPuzzle }: { runs: readonly DisplayRun[]; colorPuzzle: boolean }) {
  if (!runs.length) return colorPuzzle
    ? null
    : <span className="nonogram-clue-box nonogram-clue-box-empty">0</span>
  return <>{runs.map((run, index) => run.color
    ? <span key={index} className="nonogram-clue-box" data-color={run.color}>{run.length}</span>
    : <span key={index} className="nonogram-clue-run">{run.length}</span>)}</>
}

function PuzzleBoard({ puzzle, title, pack, chapter, leave, finish, reset, resetInput, openSettings, seedShare, committed, undo, problem, trial, challengeMode = false, testMode, elapsedMs, showTimer, hideClueConflicts = false, onMove, leaderboard, replay, showHints, hint, hintOpen, hintsUsed, hintCooldownUntil, requestHint, dismissHint, advanceHint, applyHint, reader }: {
  puzzle: PuzzleContent
  title: string
  pack?: NonogramPack
  chapter?: PackChapter
  leave: () => void
  finish?: () => void
  reset: () => void
  resetInput: () => void
  openSettings?: () => void
  seedShare?: ReactNode
  testMode: boolean
  committed: Mark[]
  undo: Mark[][]
  problem: string
  trial: boolean
  challengeMode?: boolean
  elapsedMs: number
  showTimer: boolean
  hideClueConflicts?: boolean
  onMove: (cells: Mark[], undo: Mark[][]) => void
  leaderboard?: { open: () => void }
  replay?: { label: string; backLabel?: string }
  showHints: boolean
  hint?: NonogramHintView
  hintOpen: boolean
  hintsUsed: number
  hintCooldownUntil?: number
  requestHint: () => void
  dismissHint: () => void
  advanceHint: () => void
  applyHint: () => void
  reader: boolean
}) {
  const t = useT()
  const colorPuzzle = isColorPuzzle(puzzle) ? puzzle : undefined
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  const rowRuns = displayRuns(puzzle)
  const columnRuns: DisplayRun[][] = colorPuzzle
    ? colorPuzzle.columns
    : (puzzle as Puzzle).columns.map(runs => runs.map(length => ({ length })))
  const maxRowClues = Math.max(...rowRuns.map(runs => runs.length))
  const maxColumnClues = Math.max(...columnRuns.map(runs => runs.length))
  // The clue font is half the cell size (see nonograms.css). These factors turn
  // that into the board width and height for the available container.
  const widthFactor = width + maxRowClues * (colorPuzzle ? 0.48 : 0.36) + (colorPuzzle ? 0.2 : 0.25)
  const heightFactor = height + maxColumnClues * (colorPuzzle ? 0.55 : 0.575) + 0.2
  const solved = matchesPuzzle(puzzle, committed)
  const blankMark = colorPuzzle ? 1 : 2
  const [mode, setMode] = useState<number>(colorPuzzle ? 2 : 1)
  const { cells, isPainting, pointerHandlers } = useNonogramStroke(committed, mode, solved,
    next => onMove(next, [...undo.slice(-99), committed]), Boolean(colorPuzzle))
  const rowConflicts = colorPuzzle
    ? colorPuzzle.rows.map((runs, row) =>
      !hideClueConflicts && !lineFitsColorClues(cells.slice(row * width, (row + 1) * width), runs, colorPuzzle.colors))
    : (puzzle as Puzzle).rows.map((runs, row) =>
      !hideClueConflicts && !fillsFitClues(cells.slice(row * width, (row + 1) * width) as Cell[], runs))
  const columnConflicts = colorPuzzle
    ? colorPuzzle.columns.map((runs, column) =>
      !hideClueConflicts && !lineFitsColorClues(columnCells(cells, width, height, column), runs, colorPuzzle.colors))
    : (puzzle as Puzzle).columns.map((runs, column) =>
      !hideClueConflicts && !fillsFitClues(columnCells(cells, width, height, column) as Cell[], runs))
  // A line is fulfilled when its filled runs match its clues, wherever those
  // squares sit. This is clue feedback, not a claim that the board is correct.
  const rowFulfilled = colorPuzzle
    ? colorPuzzle.rows.map((runs, row) => lineMatchesColorClues(cells.slice(row * width, (row + 1) * width), runs, colorPuzzle.colors))
    : (puzzle as Puzzle).rows.map((runs, row) =>
      lineMatchesClues(cells.slice(row * width, (row + 1) * width) as Cell[], runs))
  const columnFulfilled = colorPuzzle
    ? colorPuzzle.columns.map((runs, column) => lineMatchesColorClues(columnCells(cells, width, height, column), runs, colorPuzzle.colors))
    : (puzzle as Puzzle).columns.map((runs, column) =>
      lineMatchesClues(columnCells(cells, width, height, column) as Cell[], runs))
  // Empty lines are trivially fulfilled. Do not turn that into a check mark:
  // the rail is for lines the player has actually completed.
  const rowHasClues = rowRuns.map(runs => runs.some(run => run.length > 0))
  const columnHasClues = columnRuns.map(runs => runs.some(run => run.length > 0))
  const rowDone = rowFulfilled.map((done, row) => done && rowHasClues[row])
  const columnDone = columnFulfilled.map((done, column) => done && columnHasClues[column])
  const visibleHint = showHints && !solved ? hint : undefined
  const hintLine = visibleHint && visibleHint.kind === 'deduction' ? visibleHint.deduction
    : visibleHint?.kind === 'conflict' ? visibleHint.conflict : undefined
  const hintCells = visibleHint?.kind === 'conflict' ? new Set(visibleHint.conflict.indexes)
    : visibleHint?.kind === 'deduction' && visibleHint.stage >= 2
      ? new Set(visibleHint.deduction.forced.map(cell => cell.index)) : undefined
  const hintTarget = visibleHint?.kind === 'deduction' && visibleHint.stage >= 3
    ? visibleHint.deduction.forced[0].index : undefined
  const hintRow = hintLine?.orientation === 'row' ? hintLine.line : undefined
  const hintColumn = hintLine?.orientation === 'column' ? hintLine.line : undefined
  const hintLayout = visibleHint ? visibleHint.kind + ':' + (visibleHint.kind === 'deduction' ? visibleHint.stage : '') : 'none'
  const seconds = Math.floor(elapsedMs / 1000)
  const [focus, setFocus] = useState(0)
  const squares = useRef<(HTMLButtonElement | null)[]>([])
  const board = useRef<HTMLDivElement>(null)
  const boardRect = useRef<DOMRect | undefined>(undefined)
  const previousHintLayout = useRef('none')
  // FLIP the board whenever the hint layout changes: open, close, or a stage
  // with a different card height. E-reader and reduced-motion stay instant.
  useLayoutEffect(() => {
    const element = board.current
    if (!element) return
    const changed = hintLayout !== previousHintLayout.current
    const motion = !reader && !matchMedia('(prefers-reduced-motion: reduce)').matches
    if (changed && motion) {
      element.style.transition = 'none'
      element.style.transform = ''
    }
    const next = element.getBoundingClientRect()
    const previous = boardRect.current
    boardRect.current = next
    previousHintLayout.current = hintLayout
    if (!changed || !previous || !motion) return
    const dx = previous.left - next.left
    const dy = previous.top - next.top
    const scaleX = previous.width / Math.max(1, next.width)
    const scaleY = previous.height / Math.max(1, next.height)
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(scaleX - 1) < 0.001 && Math.abs(scaleY - 1) < 0.001) return
    element.style.transformOrigin = 'top left'
    element.style.transform = `translate(${dx}px, ${dy}px) scale(${scaleX}, ${scaleY})`
    void element.offsetWidth
    requestAnimationFrame(() => {
      element.style.transition = 'transform 180ms ease-in-out'
      element.style.transform = 'translate(0, 0) scale(1, 1)'
    })
  })

  function move(index: number, mark: number) {
    const value = markValue(cells[index], mark, cells[index] === mark ? 0 : mark, Boolean(colorPuzzle))
    if (solved || isPainting() || cells[index] === value) return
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
      move(index, event.key.toLowerCase() === 'x' ? blankMark : 0)
    } else if (colorPuzzle && /^[1-8]$/.test(event.key)) {
      const color = colorPuzzle.colors[Number(event.key) - 1]
      if (!color) return
      event.preventDefault()
      move(index, colorPuzzle.colors.indexOf(color) + 2)
    }
  }

  function autoSolve() {
    if (solved) return
    const target = solvePuzzle(puzzle)
    if (!target) return
    onMove([...target.cells], [...undo.slice(-99), committed])
  }
  const art = chapter?.background ?? chapter?.cover
  return <section className={pack ? 'play-page nonogram-play pack-play pack-' + (chapter?.theme ?? packTheme(pack)) : 'play-page nonogram-play'}
    data-color-board={colorPuzzle ? true : undefined} data-hint-open={visibleHint ? true : undefined}
    aria-labelledby="nonogram-puzzle-title">
    {art && <img className="pack-play-art" src={art} alt=""/>}
    <div className="game-navigation">
      <button className="text-button back" onClick={leave}><ArrowLeft size={17}/> {trial ? t('Back to editor') : replay?.backLabel ?? t(challengeMode ? 'Back to challenges' : 'Back')}</button>
      <div className="game-nav-tools">
        {testMode && !solved && <button className="text-button" onClick={autoSolve} title={t('Test environment')}>
          <WandSparkles size={17}/> {t('Auto solve')}
        </button>}
        {seedShare}
        {openSettings && <button className="icon-button" title={t('Nonogram settings')} aria-label={t('Nonogram settings')} onClick={openSettings}><Settings2 size={18}/></button>}
      </div>
    </div>
    <div className="play-heading">
      <div>
        {challengeMode && <div className="eyebrow">{t('Daily challenge')}</div>}
        <h1 id="nonogram-puzzle-title">{title}</h1>
      </div>
      <div className="play-meta"><span className="badge">{height} × {width}</span>
        {colorPuzzle && <span className="badge">{t('{count, plural, one {# color} other {# colors}}', { count: colorPuzzle.colors.length })}</span>}
        {showTimer && <span className="clock"><Timer size={17}/>{Math.floor(seconds / 60)}:{String(seconds % 60).padStart(2, '0')}</span>}
      </div>
    </div>
    {replay && <p className="notice replay-notice" role="status">{replay.label}</p>}
    {problem && <p className="error" role="alert">{knownMessage(t, problem)}</p>}
    <div className="play-layout">
      <div className="board-wrap">
        <div ref={board} className="nonogram-board" data-solved={solved} data-size={width} data-color={colorPuzzle ? true : undefined} style={{
          '--columns': width,
          '--row-clues': maxRowClues,
          '--cell-width-factor': widthFactor,
          '--cell-height-factor': heightFactor,
          '--cell-width-share': 1 / widthFactor,
          '--cell-height-share': 1 / (heightFactor * 1.02),
          '--cell-cap': `${1000 / widthFactor}px`,
        } as CSSProperties}>
          <div className="nonogram-column-clues" aria-hidden="true">
            <span className="nonogram-column-spacer"/>
            {columnRuns.map((runs, column) => <div key={column} data-conflict={columnConflicts[column]} data-complete={columnDone[column]} data-hint={hintColumn === column || undefined}><Clue runs={runs} colorPuzzle={Boolean(colorPuzzle)}/></div>)}
          </div>
          <div className="nonogram-cells" role="group" aria-label={t('Puzzle grid')}
            {...pointerHandlers}>
            {rowRuns.map((runs, row) => <div className="nonogram-row" key={row} role="group"
              aria-label={t('Row {row}, clues {clues}', { row: row + 1, clues: clueText(t, runs) })}>
              <div className="nonogram-row-clue" data-conflict={rowConflicts[row]} data-complete={rowDone[row]} data-hint={hintRow === row || undefined} aria-hidden="true"><Clue runs={runs} colorPuzzle={Boolean(colorPuzzle)}/></div>
              {columnRuns.map((columnRuns, column) => {
                const index = row * width + column
                const state = cells[index]
                const color = colorPuzzle && state >= 2 ? colorPuzzle.colors[state - 2] : undefined
                const filled = Boolean(color) || (!colorPuzzle && state === 1)
                return <button key={column} className="nonogram-cell"
                  ref={element => { squares.current[index] = element }}
                  type="button" tabIndex={focus === index ? 0 : -1}
                  data-mark={filled ? 1 : state === blankMark ? 2 : 0} data-color={color} data-cell={index}
                  data-hint-line={hintLine?.indexes.includes(index) || undefined}
                  data-hint-cell={hintCells?.has(index) || undefined}
                  data-hint-target={hintTarget === index || undefined}
                  aria-disabled={solved}
                  aria-description={[
                    rowConflicts[row] && t('Filled squares conflict with the row clues.'),
                    columnConflicts[column] && t('Filled squares conflict with the column clues.'),
                    rowDone[row] && t('Row clues fulfilled.'),
                    columnDone[column] && t('Column clues fulfilled.'),
                  ].filter(Boolean).join(' ') || undefined}
                  aria-label={t('Column {column}, clues {clues}, {mark}', {
                    column: column + 1, clues: clueText(t, columnRuns),
                    mark: color ? t('filled') + ' ' + colorName(t, color)
                      : state === blankMark ? t('marked blank') : state === 1 && !colorPuzzle ? t('filled') : t('unmarked'),
                  })}
                  onFocus={() => setFocus(index)}
                  onClick={event => { if (event.detail === 0) move(index, mode) }}
                  onContextMenu={event => { event.preventDefault(); move(index, blankMark) }}
                  onKeyDown={event => keyboard(event, index)}>
                  {state === blankMark && !solved && <span aria-hidden="true">×</span>}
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
        {showHints && visibleHint && <NonogramHintDrawer hint={visibleHint} open={hintOpen} hintsUsed={hintsUsed}
          cooldownUntil={hintCooldownUntil} onClose={dismissHint} onAdvance={advanceHint} onApply={applyHint}/>}
        {colorPuzzle && <div className="nonogram-palette" role="group" aria-label={t('Color palette')}>
          <button type="button" className="nonogram-blank-choice"
            aria-pressed={mode === blankMark} disabled={solved}
            aria-label={t('Mark blank')} title={t('Mark blank')}
            onClick={() => setMode(blankMark)}>
            <span className="nonogram-blank-swatch" aria-hidden="true">×</span>
          </button>
          {colorPuzzle.colors.map((color, index) => <button key={color} type="button" className="nonogram-color"
            data-color={color} aria-pressed={mode === index + 2} disabled={solved}
            aria-label={t('Fill with {color}', { color: colorName(t, color) })}
            title={t('Fill with {color}', { color: colorName(t, color) })}
            onClick={() => setMode(index + 2)}>
            <span className="nonogram-color-swatch" aria-hidden="true"/>
          </button>)}
        </div>}
        <div className="tools nonogram-tools" role="group" aria-label={t('Mark squares')}>
          {!colorPuzzle && <button aria-pressed={mode === 1} disabled={solved} onClick={() => setMode(1)}>
            <span aria-hidden="true">■</span> {t('Fill')}
          </button>}
          {!colorPuzzle && <button aria-pressed={mode === blankMark} disabled={solved} onClick={() => setMode(blankMark)}>
            <span aria-hidden="true">×</span> {t('Mark blank')}
          </button>}
          <button aria-pressed={mode === 0} disabled={solved} onClick={() => setMode(0)}>
            <span aria-hidden="true">□</span> {t('Erase')}
          </button>
          <button disabled={solved || !undo.length} onClick={() => onMove(undo[undo.length - 1], undo.slice(0, -1))}><Undo2 size={18}/> {t('Undo')}</button>
          {showHints && !solved && <NonogramHintButton hint={visibleHint} open={hintOpen}
            cooldownUntil={hintCooldownUntil} requestHint={requestHint} dismissHint={dismissHint}/>}
        </div>
        {!trial && !solved && <div className="play-footer">
          <button className="text-button" onClick={() => {
            if (confirm(t('Reset the board? Your board clears, the game stays saved, and the timer keeps running.'))) resetInput()
          }}><RotateCcw size={16}/> {t('Reset puzzle')}</button>
        </div>}
      </div>
    </div>
  </section>
}

/** Read one column of the board without allocating a row-major copy. */
function columnCells(cells: readonly Mark[], width: number, height: number, column: number) {
  return Array.from({ length: height }, (_, row) => cells[row * width + column])
}


/** The Hint tool button; its own cooldown clock keeps the board from
 * re-rendering while the progress bar advances. */
function NonogramHintButton({ hint, open, cooldownUntil, requestHint, dismissHint }: {
  hint?: NonogramHintView
  open: boolean
  cooldownUntil?: number
  requestHint: () => void
  dismissHint: () => void
}) {
  const t = useT()
  const cooldown = useHintCooldown(cooldownUntil)
  const cooling = Boolean(cooldown)
  const stage = hint?.kind === 'deduction' ? hint.stage : undefined
  const seconds = cooldown ? Math.ceil(cooldown.remaining / 1000) : 0
  return <button type="button" className="hint-trigger nonogram-hint"
    disabled={cooling && !hint}
    aria-haspopup="dialog" aria-controls={hint ? 'nonogram-hint' : undefined}
    aria-expanded={open && Boolean(hint)}
    aria-label={stage ? t('Hint, step {step} of 3', { step: stage })
      : cooling && !hint ? t('{count, plural, one {Hint available in # second} other {Hint available in # seconds}}', { count: seconds })
        : t('Hint')}
    title={cooling && !hint
      ? t('{count, plural, one {Hint available in # second} other {Hint available in # seconds}}', { count: seconds })
      : undefined}
    onClick={open ? dismissHint : requestHint}>
    <Lightbulb size={18} aria-hidden="true"/><span>{t('Hint')}</span>
    {/* Only render the status slot when there is a status, so the idle label stays centered. */}
    {(stage || (cooling && !hint)) && <span className="hint-steps" aria-hidden="true"
      data-visible={stage ? true : undefined}
      data-cooldown={cooling && !hint ? true : undefined}>
      {cooling && !hint ? seconds + 's'
        : [1, 2, 3].map(step => <span key={step} data-on={stage && step <= stage ? true : undefined}/>)}
    </span>}
    {cooldown && <HintCooldownBar cooldown={cooldown} className="hint-trigger-cooldown"/>}
  </button>
}
