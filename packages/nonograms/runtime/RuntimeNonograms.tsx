import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState,
  type CSSProperties, type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { Undo2 } from 'lucide-react'
import type {
  RuntimeClient, RuntimeCommandAction, RuntimeHintAction, RuntimeInit,
} from '../../cartridge-runtime/src/index.js'
import { GameplayHeader, StrategicHintTrigger } from '../../cartridge-design-system/src/index.js'
import { packTheme } from '../../game-sdk/src/packs.js'
import type { PixelColor } from '../src/colors.js'
import {
  findHint, fillsFitClues, isColorPuzzle, lineFitsColorClues, lineMatchesClues, lineMatchesColorClues,
  matchesPuzzle, solvePuzzle,
  type Cell, type ColorPuzzle, type HintDeduction, type HintLine, type Puzzle, type PuzzleContent,
} from '../src/puzzles.js'
import {
  hintCooldownForStage, hintCooldownRemaining, hintCooldownRemainingWhilePaused, pauseHintCooldown,
  resetNonogramInput, resumeHintCooldown,
  type NonogramLevel, type NonogramPack, type NonogramSave,
} from '../src/contracts.js'
import { hintProgress, hintStateFrom, restoreHint, type StoredHint } from '../src/hint-state.js'
import { colorName, lineName, techniqueExplanation, techniqueTitles, type RuntimeTranslate } from './copy.js'
import {
  effectivePreferences, levelTitle, newGameLevel, packLocationFor, packTitle, shareCode as makeShareCode,
  translator,
} from './helpers.js'
import { markValue, useNonogramStroke } from './stroke.js'

export interface RuntimeNonogramsHandle {
  command(action: RuntimeCommandAction): Promise<void>
  hintAction(action: RuntimeHintAction): void
  shutdown(): Promise<void>
}

interface RuntimeNonogramsProps {
  init: RuntimeInit
  client: RuntimeClient
  level: NonogramLevel
  initialSave: NonogramSave
  onMounted: () => void
  /** Live reader state from the runtime settings handshake. */
  reader?: boolean
}

type DisplayRun = { length: number; color?: PixelColor }
type EphemeralHint = { kind: 'conflict'; conflict: HintLine } | { kind: 'none'; message: string }
type Hint = StoredHint | EphemeralHint
type CooldownExtras = { hintsUsed?: number; hintCooldownUntil?: number }

const maxElapsedMs = 365 * 86_400_000
const hintTriggerId = 'nonogram-hint-trigger'
const maxHintCooldownMs = Math.max(
  hintCooldownForStage(1), hintCooldownForStage(2), hintCooldownForStage(3),
)

function isDeductionHint(hint: Hint | undefined): hint is StoredHint {
  return Boolean(hint && 'deduction' in hint)
}

function displayRuns(puzzle: PuzzleContent): DisplayRun[][] {
  return isColorPuzzle(puzzle)
    ? puzzle.rows
    : (puzzle as Puzzle).rows.map(runs => runs.map(length => ({ length })))
}

function clueText(t: RuntimeTranslate, runs: readonly DisplayRun[]) {
  return runs.length
    ? runs.map(run => run.color ? colorName(t, run.color) + ' ' + run.length : String(run.length)).join(', ')
    : '0'
}

/** Read one column of the board without allocating a row-major copy. */
function columnCells(cells: readonly number[], width: number, height: number, column: number) {
  return Array.from({ length: height }, (_, row) => cells[row * width + column] ?? 0)
}

function Clue({ runs, colorPuzzle }: { runs: readonly DisplayRun[]; colorPuzzle: boolean }) {
  if (!runs.length) return colorPuzzle
    ? null
    : <span className="nonogram-clue-box nonogram-clue-box-empty">0</span>
  return <>{runs.map((run, index) => run.color
    ? <span key={index} className="nonogram-clue-box" data-color={run.color}>{run.length}</span>
    : <span key={index} className="nonogram-clue-run">{run.length}</span>)}</>
}

function hintStageBody(t: RuntimeTranslate, deduction: HintDeduction, stage: 1 | 2 | 3) {
  if (stage === 1) return techniqueExplanation(t, deduction)
  if (stage === 2) return t('The highlighted squares in {line} are forced. Every remaining placement agrees about them.',
    { line: lineName(t, deduction) })
  const target = deduction.forced[0]
  if (!target) return ''
  const row = Math.floor(target.index / deduction.width) + 1
  const column = target.index % deduction.width + 1
  const color = target.value >= 2 && deduction.colors ? deduction.colors[target.value - 2] : undefined
  if (color) return t('Fill row {row}, column {column} with {color}.', { row, column, color: colorName(t, color) })
  if (deduction.colors) return t('Mark row {row}, column {column} blank.', { row, column })
  return target.value === 1
    ? t('Fill row {row}, column {column}.', { row, column })
    : t('Mark row {row}, column {column} blank.', { row, column })
}

export const RuntimeNonograms = forwardRef<RuntimeNonogramsHandle, RuntimeNonogramsProps>(function RuntimeNonograms({
  init, client, level, initialSave, onMounted, reader,
}, ref) {
  const isGameplay = init.mode === 'gameplay'
  const t = useCallback((message: string, values?: Record<string, string | number>) =>
    translator(init)(message, values), [init])
  const preferences = useMemo(() => effectivePreferences(init), [init])
  const puzzle = level.content
  const colorPuzzle: ColorPuzzle | undefined = isColorPuzzle(puzzle) ? puzzle : undefined
  const pack = init.pack as NonogramPack | undefined
  const packLocation = packLocationFor(init, level)
  const chapter = packLocation?.location.chapter
  const packRules = packLocation?.rules
  const hideClueConflicts = Boolean(packRules?.hideClueConflicts)
  const challengeMode = Boolean(init.challenge)
  const showHints = preferences.nonogramHints !== false && packRules?.hints !== false
  const viewer = reader ?? init.reader
  const showTimer = Boolean(packRules?.timeTrial) || (preferences.nonogramTimer !== false && !viewer)
  const restored: { hint?: StoredHint; open: boolean } = useMemo(
    () => isGameplay ? restoreHint(puzzle, initialSave) : { open: false },
    [isGameplay, puzzle, initialSave])
  const initialSaveState = useMemo(() => restored.hint || !initialSave.hintState
    ? initialSave : { ...initialSave, hintState: undefined }, [initialSave, restored])
  const [save, setSave] = useState(initialSaveState)
  const saveRef = useRef(save)
  saveRef.current = save
  const [clockMs, setClockMs] = useState(initialSave.elapsedMs)
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const [solving, setSolving] = useState(false)
  const solvingRef = useRef(solving)
  solvingRef.current = solving
  const [hint, setHint] = useState<Hint | undefined>(restored.hint)
  const [hintOpen, setHintOpen] = useState(restored.open)
  const [hintNow, setHintNow] = useState(() => Date.now())
  const [hintCooldownDuration, setHintCooldownDuration] = useState(() => restored.hint
    ? hintCooldownForStage(restored.hint.revealed)
    : (initialSave.hintCooldownPausedAt !== undefined || hintCooldownRemaining(initialSave, Date.now()) > 0)
      ? maxHintCooldownMs : 0)
  const [hintPanelGlow, setHintPanelGlow] = useState(0)
  const [hintTriggerShake, setHintTriggerShake] = useState(0)
  const [hintNextShake, setHintNextShake] = useState(0)
  const [hintLayoutTick, setHintLayoutTick] = useState(0)
  const hintOpenRef = useRef(hintOpen)
  hintOpenRef.current = hintOpen
  const hintRef = useRef(hint)
  hintRef.current = hint
  const dismissHintRef = useRef<() => void>(() => undefined)
  const hintSent = useRef(false)
  const hintPublished = useRef('')
  const [focus, setFocus] = useState(0)
  const [mode, setMode] = useState<number>(colorPuzzle ? 2 : 1)
  const started = useRef<number | undefined>(undefined)
  const touched = useRef(init.initialState !== undefined || initialSave.completed)
  const reported = useRef(false)
  const disposed = useRef(false)
  const checkpointChain = useRef<Promise<void>>(Promise.resolve())
  const pageRef = useRef<HTMLElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const squares = useRef<(HTMLButtonElement | null)[]>([])

  const finished = save.completed
  const solved = finished
  const share = useMemo(() => makeShareCode(init, level), [init, level])
  const packArt = chapter?.background ?? chapter?.cover
  const disabled = !isGameplay || paused || finished || solving
  const blankMark = colorPuzzle ? 1 : 2

  const rowRuns = useMemo(() => displayRuns(puzzle), [puzzle])
  const columnRuns = useMemo<DisplayRun[][]>(() => colorPuzzle
    ? colorPuzzle.columns
    : (puzzle as Puzzle).columns.map(runs => runs.map(length => ({ length }))), [puzzle, colorPuzzle])
  const width = puzzle.columns.length
  const height = puzzle.rows.length
  const maxRowClues = Math.max(...rowRuns.map(runs => runs.length))
  const maxColumnClues = Math.max(...columnRuns.map(runs => runs.length))
  // The clue font is half the cell size (see nonograms.css). These factors turn
  // that into the board width and height for the available container.
  const widthFactor = width + maxRowClues * (colorPuzzle ? 0.48 : 0.36) + (colorPuzzle ? 0.2 : 0.25)
  const heightFactor = height + maxColumnClues * (colorPuzzle ? 0.55 : 0.575) + 0.2
  const boardStyle = {
    '--columns': width,
    '--row-clues': maxRowClues,
    '--cell-width-factor': widthFactor,
    '--cell-height-factor': heightFactor,
    '--cell-width-share': 1 / widthFactor,
    '--cell-height-share': 1 / (heightFactor * 1.02),
    '--cell-cap': `${1000 / widthFactor}px`,
  } as CSSProperties
  const rowHasClues = rowRuns.map(runs => runs.some(run => run.length > 0))
  const columnHasClues = columnRuns.map(runs => runs.some(run => run.length > 0))

  const { cells, isPainting, pointerHandlers } = useNonogramStroke(
    save.board as number[], mode, disabled,
    next => {
      const current = saveRef.current
      onBoardChange(next, [...current.undo.slice(-99), current.board] as number[][])
    }, Boolean(colorPuzzle))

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
  // clue feedback is for lines the player has actually completed.
  const rowDone = rowFulfilled.map((done, row) => done && rowHasClues[row])
  const columnDone = columnFulfilled.map((done, column) => done && columnHasClues[column])

  const visibleHint = showHints && !finished ? hint : undefined
  const panelVisible = Boolean(hintOpen && visibleHint)
  const hintLine = visibleHint
    ? isDeductionHint(visibleHint)
      ? visibleHint.deduction
      : visibleHint.kind === 'conflict' ? visibleHint.conflict : undefined
    : undefined
  const hintCells = visibleHint
    ? isDeductionHint(visibleHint)
      ? visibleHint.stage >= 2 ? new Set(visibleHint.deduction.forced.map(cell => cell.index)) : undefined
      : visibleHint.kind === 'conflict' ? new Set(visibleHint.conflict.indexes) : undefined
    : undefined
  const hintTarget = isDeductionHint(visibleHint) && visibleHint.stage >= 3
    ? visibleHint.deduction.forced[0]?.index : undefined
  const hintRow = hintLine?.orientation === 'row' ? hintLine.line : undefined
  const hintColumn = hintLine?.orientation === 'column' ? hintLine.line : undefined

  useEffect(() => {
    setHintNow(Date.now())
  }, [save.hintCooldownUntil, save.hintCooldownPausedAt])

  const hintCooldown = save.hintCooldownPausedAt !== undefined
    ? hintCooldownRemainingWhilePaused(save)
    : hintCooldownRemaining(save, hintNow)
  const hintCoolingDown = hintCooldown > 0
  useEffect(() => {
    if (paused || finished || !hintCoolingDown) return
    const timer = setInterval(() => setHintNow(Date.now()), 100)
    return () => clearInterval(timer)
  }, [paused, finished, hintCoolingDown])

  /**
   * The game reports where its playable content starts; the platform owns the
   * panel slot above it. Re-emit when the board/controls move or the runtime
   * viewport changes (rotation, text scaling, header wrapping).
   */
  useEffect(() => {
    const page = pageRef.current
    if (!page) return
    const bump = () => setHintLayoutTick(value => value + 1)
    const observer = new ResizeObserver(bump)
    observer.observe(page)
    if (boardRef.current) observer.observe(boardRef.current)
    const controls = page.querySelector('.play-controls')
    if (controls) observer.observe(controls)
    window.addEventListener('resize', bump)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', bump)
    }
  }, [])

  function playAreaTop() {
    const page = pageRef.current
    if (!page) return undefined
    const boardTop = boardRef.current?.querySelector('.nonogram-board')?.getBoundingClientRect().top
    const controlsTop = page.querySelector('.play-controls')?.getBoundingClientRect().top
    // On desktop the controls column starts beside the header and only its
    // content sits next to the board; the board top is the real lower boundary
    // in both layouts, with controls below the board on narrow screens.
    const boundary = boardTop ?? controlsTop ?? Infinity
    return Number.isFinite(boundary) ? Math.max(0, boundary) : undefined
  }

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
    checkpointChain.current = checkpointChain.current.then(async () => {
      if (disposed.current) return
      const ack = await client.checkpoint({ data, completed: data.completed })
      if (!ack.ok && ack.error !== 'runtime_closed' && ack.error !== 'state_change_not_allowed') {
        client.error('checkpoint_failed', ack.error ?? 'save_failed')
      }
    }).catch(() => undefined)
    return checkpointChain.current
  }

  function commit(next: NonogramSave) {
    saveRef.current = next
    setSave(next)
    setClockMs(next.elapsedMs)
    if (next.completed) started.current = undefined
    return queueCheckpoint()
  }

  function snapshot(next: NonogramSave) {
    const now = Date.now()
    const current = saveRef.current
    const elapsedMs = pausedRef.current || current.completed
      ? current.elapsedMs : current.elapsedMs + Math.max(0, now - (started.current ?? now))
    started.current = now
    setClockMs(elapsedMs)
    return commit({ ...next, elapsedMs } as NonogramSave)
  }

  function checkpoint() {
    if (!isGameplay || pausedRef.current || saveRef.current.completed) return Promise.resolve()
    return commit({ ...saveRef.current, elapsedMs: takeElapsed() } as NonogramSave)
  }

  function buildSave(current: NonogramSave, board: number[], undo: number[][]): NonogramSave {
    return current.format === 1
      ? { ...current, format: 1, board: board as Cell[], undo: undo as Cell[][] }
      : { ...current, format: 2, board, undo }
  }

  function updateSave(current: NonogramSave, extras: CooldownExtras) {
    const next = { ...current } as NonogramSave
    if (extras.hintsUsed !== undefined) next.hintsUsed = extras.hintsUsed
    if (extras.hintCooldownUntil !== undefined) next.hintCooldownUntil = extras.hintCooldownUntil
    return next
  }

  function saveWithHint(current: NonogramSave, nextHint: Hint | undefined, open: boolean) {
    const next = { ...current } as NonogramSave
    if (isDeductionHint(nextHint)) next.hintState = hintStateFrom(nextHint, open)
    else delete next.hintState
    return next
  }

  function persistHintState(nextHint: StoredHint | undefined, open: boolean, extras: CooldownExtras = {}) {
    return snapshot(saveWithHint(updateSave(saveRef.current, extras), nextHint, open))
  }

  function focusHintTrigger() {
    window.requestAnimationFrame(() => document.getElementById(hintTriggerId)?.focus())
  }

  function openHintPanel() {
    setHintOpen(true)
    setHintPanelGlow(value => value + 1)
  }

  function showHint(next: Hint) {
    setHint(next)
    openHintPanel()
  }

  function clearHint() {
    setHintOpen(false)
    setHint(undefined)
  }

  function dismissHint() {
    setHintOpen(false)
    focusHintTrigger()
    if (!isDeductionHint(hint)) { setHint(undefined); return }
    // Closing never evaluates or clears the original deduction. It stays stored
    // with its progression so the next Hint press can evaluate it against the
    // current board (reopen immediately if still relevant, otherwise request a
    // new hint while respecting the remaining cooldown).
    void persistHintState(hint, false)
  }
  dismissHintRef.current = dismissHint

  /**
   * While a hint is open (or dismissed for later evaluation), board changes
   * never close, replace or revalidate it. The original deduction, stage and
   * highlights stay exactly as revealed; only Reset, puzzle completion,
   * Auto Solve and the next Hint evaluation may clear it. Ephemeral conflict /
   * no-hint messages also stay while open and are never persisted. Cooldown is
   * never started or reset here; only revealing a new stage does.
   */
  function onBoardChange(board: number[], undo: number[][], dropHint = false) {
    const current = saveRef.current
    const completed = matchesPuzzle(puzzle, board)
    const deductionHint = isDeductionHint(hint) ? hint : undefined
    let drop = dropHint || completed
    // A closed ephemeral message is not kept; an open one stays until dismissed.
    if (hint && !deductionHint && !hintOpen) drop = true
    if (hint && drop) clearHint()
    touched.current = true
    const next = buildSave(current, board, undo)
    next.completed = completed
    next.completedAt = completed ? Date.now() : undefined
    if (deductionHint && !drop) next.hintState = hintStateFrom(deductionHint, hintOpen)
    else delete next.hintState
    void snapshot(next)
  }

  function move(index: number, mark: number) {
    if (disabled || isPainting()) return
    const value = markValue(cells[index] ?? 0, mark, cells[index] === mark ? 0 : mark, Boolean(colorPuzzle))
    if (cells[index] === value) return
    const next = [...cells]
    next[index] = value
    const current = saveRef.current
    onBoardChange(next, [...current.undo.slice(-99), current.board] as number[][])
  }

  function undoMove() {
    if (disabled || finished) return
    const current = saveRef.current
    const board = current.undo.at(-1)
    if (!board) return
    onBoardChange([...board], current.undo.slice(0, -1) as number[][])
  }

  function hintCooldownActive(current: NonogramSave, now = Date.now()) {
    return (current.hintCooldownPausedAt !== undefined
      ? hintCooldownRemainingWhilePaused(current)
      : hintCooldownRemaining(current, now)) > 0
  }

  /** Request a fresh line deduction. A successful hint starts its first cooldown. */
  function requestHint() {
    if (!isGameplay || pausedRef.current || finished || !showHints) return
    const current = saveRef.current
    const now = Date.now()
    if (hintCooldownActive(current, now)) return
    const result = findHint(puzzle, current.board)
    if (result.kind === 'none') {
      showHint({ kind: 'none', message: t('No line can force a square from the current marks. Check your blank marks or try a different line.') })
      return
    }
    if (result.kind === 'conflict') {
      showHint({ kind: 'conflict', conflict: result.conflict })
      return
    }
    const revealNow = Date.now()
    const nextHint: StoredHint = { deduction: result.deduction, stage: 1, revealed: 1 }
    setHintNow(revealNow)
    setHintCooldownDuration(hintCooldownForStage(1))
    showHint(nextHint)
    touched.current = true
    void persistHintState(nextHint, true, {
      hintsUsed: (current.hintsUsed ?? 0) + 1,
      hintCooldownUntil: revealNow + hintCooldownForStage(1),
    })
  }

  /** Revisit an already revealed stage without touching the cooldown or usage. */
  function viewHintStage(stage: number) {
    if (!isDeductionHint(hint) || stage < 1 || stage > hint.revealed || stage === hint.stage) return
    const nextHint: StoredHint = { ...hint, stage: stage as 1 | 2 | 3 }
    setHint(nextHint)
    void persistHintState(nextHint, hintOpen)
  }

  /** Reveal the next hint stage. Each new stage starts its own cooldown. */
  function advanceHint() {
    if (!isGameplay || pausedRef.current || finished || !isDeductionHint(hint) || hint.revealed >= 3) return false
    const now = Date.now()
    if (hintCooldownActive(saveRef.current, now)) return false
    const nextStage = (hint.revealed + 1) as 2 | 3
    const nextHint: StoredHint = { ...hint, stage: nextStage, revealed: nextStage }
    setHint(nextHint)
    setHintNow(now)
    setHintCooldownDuration(hintCooldownForStage(nextStage))
    touched.current = true
    void persistHintState(nextHint, hintOpen, { hintCooldownUntil: now + hintCooldownForStage(nextStage) })
    return true
  }

  /** Process platform hint panel intents. Stage bounds, cooldown and saves stay here. */
  function handleHintAction(action: RuntimeHintAction) {
    if (action === 'close') {
      if (hintOpenRef.current && hintRef.current) dismissHintRef.current()
      return
    }
    if (!isGameplay || pausedRef.current || finished || !hintOpenRef.current) return
    const current = hintRef.current
    if (!isDeductionHint(current)) return
    if (action === 'previous') {
      if (current.stage > 1) viewHintStage(current.stage - 1)
      return
    }
    if (action === 'next') {
      if (current.stage < current.revealed) viewHintStage(current.stage + 1)
      return
    }
    if (current.stage < current.revealed) {
      viewHintStage(current.stage + 1)
      return
    }
    if (current.stage === current.revealed && current.revealed < 3 && !advanceHint()) {
      setHintNextShake(value => value + 1)
    }
  }

  function currentHintCooldown() {
    const current = saveRef.current
    const remaining = current.hintCooldownPausedAt !== undefined
      ? hintCooldownRemainingWhilePaused(current)
      : hintCooldownRemaining(current, Date.now())
    return Math.max(0, remaining)
  }

  function handleHintTrigger() {
    if (!isGameplay || pausedRef.current || finished || !showHints) return
    const coolingDown = hintCooldownActive(saveRef.current, Date.now())
    if (hint) {
      if (hintOpen) {
        // While the platform hint panel is open, pressing Hint only draws
        // attention to the existing deduction; it never advances, evaluates,
        // closes or shakes.
        setHintPanelGlow(value => value + 1)
        return
      }
      if (isDeductionHint(hint)) {
        // Evaluate the previous deduction against the current board. Still
        // relevant (including partially applied) reopens the same stage for
        // free; fully applied or no longer relevant requests a new hint, which
        // then respects the remaining cooldown.
        const progress = hintProgress(puzzle, saveRef.current.board, hint.deduction)
        if (progress === 'pending') {
          openHintPanel()
          void persistHintState(hint, true)
          return
        }
        setHint(undefined)
        void persistHintState(undefined, false)
      } else {
        setHint(undefined)
      }
    }
    if (coolingDown) {
      setHintTriggerShake(value => value + 1)
      return
    }
    requestHint()
  }

  function resetInput() {
    if (!isGameplay || pausedRef.current || finished || solvingRef.current) return
    clearHint()
    setFocus(0)
    touched.current = true
    void snapshot(resetNonogramInput(saveRef.current))
  }

  function pauseGame() {
    if (!isGameplay || pausedRef.current || finished) return
    const now = Date.now()
    const elapsedMs = takeElapsed()
    const pausedSave = pauseHintCooldown({ ...saveRef.current, elapsedMs }, now) as NonogramSave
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
    const resumed = resumeHintCooldown(saveRef.current, now) as NonogramSave
    pausedRef.current = false
    setPaused(false)
    started.current = now
    saveRef.current = resumed
    setSave(resumed)
    setHintNow(now)
    void queueCheckpoint()
    // With a hint open, the platform panel takes focus on resume; otherwise
    // return keyboard focus to the board.
    if (!hintOpen) {
      window.requestAnimationFrame(() => boardRef.current?.querySelector<HTMLButtonElement>('.nonogram-cell[tabindex="0"]')
        ?.focus({ preventScroll: true }))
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
    if (!isGameplay || !init.allowNewGame || init.challenge || init.replay || level.pack || solvingRef.current) return
    setSolving(true)
    solvingRef.current = true
    try {
      const next = await newGameLevel(init, level)
      if (disposed.current) return
      client.newGame(next, init.playOptions)
    } catch (error) {
      if (!disposed.current) client.error('new_game_failed', error instanceof Error ? error.message : 'new_game_failed')
    } finally {
      if (!disposed.current) {
        setSolving(false)
        solvingRef.current = false
      }
    }
  }

  function autoSolve() {
    if (!isGameplay || pausedRef.current || finished || solvingRef.current || !init.testMode
        || saveRef.current.completed) return
    const target = solvePuzzle(puzzle)
    if (!target) return
    const current = saveRef.current
    clearHint()
    touched.current = true
    onBoardChange([...target.cells], [...current.undo.slice(-99), current.board] as number[][], true)
  }

  function cleanup() {
    if (disposed.current) return
    disposed.current = true
  }

  async function shutdown() {
    if (isGameplay && !disposed.current) {
      const current = saveRef.current
      if (!pausedRef.current && !current.completed) {
        saveRef.current = { ...current, elapsedMs: takeElapsed() } as NonogramSave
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
    hintAction(action) {
      handleHintAction(action)
    },
    shutdown,
  }))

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
      share: (init.mode === 'gameplay' || init.mode === 'review') && init.capabilities.seedSharing && Boolean(share),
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
        // With a hint open, Escape dismisses only the hint. Focus can be in the
        // platform panel (handled there) or back in the gameplay document.
        if (hintOpenRef.current && hintRef.current && !pausedRef.current &&
            !saveRef.current.completed) {
          dismissHintRef.current()
          return
        }
        client.controlRequest('back')
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  })

  useEffect(() => {
    onMounted()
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
        title: t(challengeMode ? 'Daily challenge completed' : 'Puzzle solved!'),
        primary: final.elapsedMs,
        metrics: showHints ? [{ label: t('Hints used'), value: final.hintsUsed ?? 0 }] : [],
        celebrate: true,
        ranked: true,
        ...(init.allowNewGame && !challengeMode && !init.replay && !level.pack ? { newGame: true } : {}),
      })
    })()
  }, [isGameplay, finished, challengeMode, showHints, init, level, client, t])

  function cellKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>, index: number) {
    if (disabled) return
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
      squares.current[directions[event.key]!]?.focus()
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

  const labels = init.platformLabels
  const hintView = visibleHint ? (() => {
    if (!isDeductionHint(visibleHint)) {
      if (visibleHint.kind === 'conflict') {
        return {
          title: t('Resolve the conflict'),
          body: t('The marks in {line} no longer fit its clues. Undo a mark in the highlighted line.',
            { line: lineName(t, visibleHint.conflict) }),
          step: undefined as 1 | 2 | 3 | undefined,
          revealedStep: undefined as 1 | 2 | 3 | undefined,
        }
      }
      return {
        title: t('No hint available'),
        body: visibleHint.message,
        step: undefined as 1 | 2 | 3 | undefined,
        revealedStep: undefined as 1 | 2 | 3 | undefined,
      }
    }
    const { deduction, stage, revealed } = visibleHint
    return {
      title: stage === 1 ? t(techniqueTitles[deduction.technique])
        : stage === 2 ? t('The forced squares') : t('The deduction'),
      body: hintStageBody(t, deduction, stage),
      step: stage,
      revealedStep: revealed,
    }
  })() : undefined

  // Publish the hint snapshot and playable-area boundary for the platform
  // panel. Cooldown values are snapshots; the platform animates between them
  // and the game remains authoritative when it processes an action. The
  // trigger ticks its cooldown locally; snapshots are emitted only on
  // state/layout changes so no per-tick messages cross the runtime boundary.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!panelVisible || !visibleHint || !hintView) {
      if (hintSent.current) {
        hintSent.current = false
        hintPublished.current = ''
        client.hint({ open: false })
      }
      return
    }
    // Measure after layout settles (rAF) so transient font/layout frames cannot
    // publish a stale playable-area boundary; a ResizeObserver bump re-schedules.
    let frame = 0
    const publish = () => {
      const top = playAreaTop()
      if (top === undefined) return
      const staged = isDeductionHint(visibleHint)
      const remaining = currentHintCooldown()
      const payload = {
        open: true as const, title: hintView.title, body: hintView.body, playAreaTop: top,
        ...(staged ? {
          step: hintView.step!, revealedStep: hintView.revealedStep!, steps: 3 as const,
          coolingDown: remaining > 0, remainingMs: remaining,
          durationMs: hintCooldownForStage(hintView.revealedStep ?? 1),
        } : {}),
        glowKey: hintPanelGlow,
        nextShakeKey: hintNextShake,
      }
      const key = JSON.stringify(payload)
      if (key === hintPublished.current) return
      hintPublished.current = key
      hintSent.current = true
      client.hint(payload)
    }
    frame = window.requestAnimationFrame(publish)
    return () => window.cancelAnimationFrame(frame)
  }, [client, panelVisible, visibleHint, hintView?.title, hintView?.body, hintView?.step, hintView?.revealedStep,
    hintPanelGlow, hintNextShake, hintLayoutTick, paused])

  const hintUnavailable = hintCoolingDown && (!hint || hintOpen)
  const subtitle = [
    challengeMode ? t('Daily challenge') : pack ? packTitle(init, pack) : t('Quick Play'),
    ...(pack && !challengeMode ? [levelTitle(init, level)] : []),
    ...(level.difficulty ? [t(level.difficulty)] : []),
    `${height} × ${width}`,
    ...(colorPuzzle ? [t('{count, plural, one {# color} other {# colors}}', { count: colorPuzzle.colors.length })] : []),
  ].join(' · ')

  return <section ref={pageRef}
    className={'cds cds-gameplay-page play-page nonogram-play' +
      (pack ? ` pack-play pack-${chapter?.theme ?? packTheme(pack)}` : '')}
    data-color-board={colorPuzzle ? true : undefined}
    data-hint-open={panelVisible || undefined}
    data-paused={paused || undefined}
    aria-labelledby="nonogram-title">
    {packArt && <img className="pack-play-art" alt="" src={packArt}/>}
    <div ref={headerRef} className="nonogram-header-region"
      aria-hidden={panelVisible || undefined} inert={panelVisible || undefined}>
      <GameplayHeader titleId="nonogram-title" title={t('Nonograms')} subtitle={subtitle}
        timeMs={showTimer ? clockMs : undefined} labels={labels} locale={init.locale}/>
    </div>
    <div className="play-layout" data-finished={finished || undefined}>
      <div className="board-wrap" ref={boardRef}>
        <div className="nonogram-board" data-solved={solved} data-size={width}
          data-color={colorPuzzle ? true : undefined} style={boardStyle}>
          <div className="nonogram-column-clues" aria-hidden="true">
            <span className="nonogram-column-spacer"/>
            {columnRuns.map((runs, column) => <div key={column}
              data-conflict={columnConflicts[column]} data-complete={columnDone[column]}
              data-hint={hintColumn === column || undefined}>
              <Clue runs={runs} colorPuzzle={Boolean(colorPuzzle)}/>
            </div>)}
          </div>
          <div className="nonogram-cells" role="group" aria-label={t('Puzzle grid')} {...pointerHandlers}>
            {rowRuns.map((runs, row) => <div className="nonogram-row" key={row} role="group"
              aria-label={t('Row {row}, clues {clues}', { row: row + 1, clues: clueText(t, runs) })}>
              <div className="nonogram-row-clue" data-conflict={rowConflicts[row]}
                data-complete={rowDone[row]} data-hint={hintRow === row || undefined} aria-hidden="true">
                <Clue runs={runs} colorPuzzle={Boolean(colorPuzzle)}/>
              </div>
              {columnRuns.map((_, column) => {
                const index = row * width + column
                const state = cells[index] ?? 0
                const color = colorPuzzle && state >= 2 ? colorPuzzle.colors[state - 2] : undefined
                const filled = Boolean(color) || (!colorPuzzle && state === 1)
                return <button key={column} className="nonogram-cell"
                  ref={element => { squares.current[index] = element }}
                  type="button" disabled={disabled} tabIndex={!disabled && focus === index ? 0 : -1}
                  data-mark={filled ? 1 : state === blankMark ? 2 : 0} data-color={color} data-cell={index}
                  data-hint-line={hintLine?.indexes.includes(index) || undefined}
                  data-hint-cell={hintCells?.has(index) || undefined}
                  data-hint-target={hintTarget === index || undefined}
                  aria-description={[
                    rowConflicts[row] && t('Filled squares conflict with the row clues.'),
                    columnConflicts[column] && t('Filled squares conflict with the column clues.'),
                    rowDone[row] && t('Row clues fulfilled.'),
                    columnDone[column] && t('Column clues fulfilled.'),
                  ].filter(Boolean).join(' ') || undefined}
                  aria-label={t('Column {column}, clues {clues}, {mark}', {
                    column: column + 1, clues: clueText(t, columnRuns[column] ?? []),
                    mark: color ? t('filled') + ' ' + colorName(t, color)
                      : state === blankMark ? t('marked blank')
                        : state === 1 && !colorPuzzle ? t('filled') : t('unmarked'),
                  })}
                  onFocus={() => setFocus(index)}
                  onClick={event => { if (event.detail === 0) move(index, mode) }}
                  onContextMenu={event => { event.preventDefault(); if (!disabled) move(index, blankMark) }}
                  onKeyDown={event => cellKeyDown(event, index)}>
                  {state === blankMark && !solved && <span aria-hidden="true">×</span>}
                </button>
              })}
            </div>)}
          </div>
        </div>
      </div>
      {isGameplay && <div className="play-controls">
        {colorPuzzle && <div className="nonogram-palette" role="group" aria-label={t('Color palette')}>
          <button type="button" className="cds-button cds-button--quiet cds-button--icon nonogram-blank-choice"
            aria-pressed={mode === blankMark} disabled={disabled}
            aria-label={t('Mark blank')} title={t('Mark blank')}
            onClick={() => setMode(blankMark)}>
            <span className="nonogram-blank-swatch" aria-hidden="true">×</span>
          </button>
          {colorPuzzle.colors.map((color, index) => <button key={color} type="button"
            className="cds-button cds-button--quiet cds-button--icon nonogram-color"
            data-color={color} aria-pressed={mode === index + 2} disabled={disabled}
            aria-label={t('Fill with {color}', { color: colorName(t, color) })}
            title={t('Fill with {color}', { color: colorName(t, color) })}
            onClick={() => setMode(index + 2)}>
            <span className="nonogram-color-swatch" aria-hidden="true"/>
          </button>)}
        </div>}
        <div className="tools nonogram-tools" role="group" aria-label={t('Mark squares')}>
          {!colorPuzzle && <>
            <button type="button" className="cds-button cds-button--compact nonogram-tool"
              aria-pressed={mode === 1} disabled={disabled} onClick={() => setMode(1)}>
              <span aria-hidden="true">■</span> {t('Fill')}
            </button>
            <button type="button" className="cds-button cds-button--compact nonogram-tool"
              aria-pressed={mode === blankMark} disabled={disabled} onClick={() => setMode(blankMark)}>
              <span aria-hidden="true">×</span> {t('Mark blank')}
            </button>
          </>}
          <button type="button" className="cds-button cds-button--compact nonogram-tool"
            aria-pressed={mode === 0} disabled={disabled} onClick={() => setMode(0)}>
            <span aria-hidden="true">□</span> {t('Erase')}
          </button>
          <button type="button" className="cds-button cds-button--compact nonogram-tool"
            disabled={disabled || !save.undo.length} onClick={undoMove}>
            <Undo2 size={18} aria-hidden="true"/> {t('Undo')}
          </button>
          {showHints && <StrategicHintTrigger labels={labels} id={hintTriggerId}
            className="cds-button--compact nonogram-tool nonogram-hint" open={panelVisible}
            hasHint={Boolean(hint)} step={isDeductionHint(hint) ? hint.stage : undefined}
            coolingDown={hintCoolingDown} cooldownRemainingMs={hintCooldown}
            cooldownDurationMs={hintCooldownDuration}
            disabled={disabled} ariaDisabled={hintUnavailable}
            shakeKey={hintTriggerShake} onClick={handleHintTrigger}/>}
        </div>
      </div>}
    </div>
  </section>
})
