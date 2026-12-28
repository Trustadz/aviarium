import {
  forwardRef, useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { Eraser, Pencil, Redo2, Undo2 } from 'lucide-react'
import type {
  RuntimeClient, RuntimeCommandAction, RuntimeHintAction, RuntimeInit,
} from '../../cartridge-runtime/src/index.js'
import { GameplayHeader, StrategicHintTrigger } from '../../cartridge-design-system/src/index.js'
import {
  candidateMasks, conflicts, rulesFor, sudokuGeometry, sudokuSize, type Board,
} from '../src/rules.js'
import { logicalHint, type LogicalStep } from '../src/logic.js'
import { validate } from '../src/solver.js'
import {
  hintCooldownForStage, hintCooldownRemaining, hintCooldownRemainingWhilePaused, pauseHintCooldown,
  resetSudokuInput, resumeHintCooldown, type Preferences, type PublishedLevel, type SudokuSave,
} from '../src/contracts.js'
import {
  effectiveChapterRules, packStopAt, packTheme,
} from '../../game-sdk/src/packs.js'
import type { PublishedPack } from '../src/packs.js'
import {
  aidsFor, effectivePreferences, levelTitle, packLocationFor, packTitle,
  presentationFacts, shareCode as makeShareCode, translator, newGameLevel,
} from './helpers.js'
import { hintErrorTitles, stepExplanation, technique } from './copy.js'
import { hintStepProgress } from '../src/hints.js'
import { hintStateFrom, restoreHint, type StoredHint } from '../src/hint-state.js'
import { Grid } from './Grid.js'
import { sudokuCompletionWave } from '../src/completion.js'

export interface RuntimeSudokuHandle {
  command(action: RuntimeCommandAction): Promise<void>
  hintAction(action: RuntimeHintAction): void
  shutdown(): Promise<void>
}

type Hint = { cells?: readonly number[]; kind?: 'conflict' | 'unsolvable' | 'none' } &
  (StoredHint | { stage?: never; message: string })

interface RuntimeSudokuProps {
  init: RuntimeInit
  client: RuntimeClient
  level: PublishedLevel
  initialSave: SudokuSave
  onMounted: () => void
}

const maxElapsedMs = 365 * 86_400_000
const hintTriggerId = 'sudoku-hint-trigger'

function digitUsedUp(entries: readonly number[], digit: number) {
  return entries.filter(value => value === digit).length >= sudokuSize(entries.length)
}

export const RuntimeSudoku = forwardRef<RuntimeSudokuHandle, RuntimeSudokuProps>(function RuntimeSudoku({
  init, client, level, initialSave, onMounted,
}, ref) {
  const isGameplay = init.mode === 'gameplay'
  const t = useCallback((message: string, values?: Record<string, string | number>) =>
    translator(init)(message, values), [init])
  const preferences = useMemo(() => effectivePreferences(init), [init])
  const givens = useMemo(() => Array.from(level.grid, Number), [level.grid])
  const pack = init.pack as PublishedPack | undefined
  const packLocation = packLocationFor(init, level)
  const chapter = packLocation?.location.chapter
  const packRules = packLocation?.rules
  const diagonal = level.ruleset === 2
  const size = sudokuSize(givens.length)
  const boardRules = rulesFor(diagonal, size)
  const lifeLimit = packRules?.lives
  const challengeMode = init.challenge
  const showHints = Boolean(preferences.hints && packRules?.hints !== false)
  const showAutoNotes = Boolean(preferences.autoNotes && packRules?.autoNotes !== false)
  const showTimer = challengeMode ? preferences.timer !== false && !init.reader
    : packRules?.timeTrial || (preferences.timer && !init.reader)
  const solution = useMemo(() => {
    if (!lifeLimit) return undefined
    const result = validate(givens, 65_000, diagonal)
    return result.kind === 'unique' ? result.solution : undefined
  }, [givens, lifeLimit, diagonal])
  const restored = useMemo(() => isGameplay ? restoreHint(initialSave, diagonal) : { open: false },
    [initialSave, diagonal, isGameplay])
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
  const [selected, select] = useState(Math.max(givens.indexOf(0), 0))
  const [note, setNote] = useState(false)
  const [lockedDigit, setLockedDigit] = useState(0)
  const [hint, setHint] = useState<Hint | undefined>(restored.hint)
  const [hintOpen, setHintOpen] = useState(restored.open)
  const [hintNow, setHintNow] = useState(() => Date.now())
  const [hintCooldownDuration, setHintCooldownDuration] = useState(() => restored.hint?.stage
    ? hintCooldownForStage(restored.hint.revealed)
    : (initialSave.hintCooldownPausedAt !== undefined || hintCooldownRemaining(initialSave, Date.now()) > 0)
      ? Math.max(hintCooldownForStage(1), hintCooldownForStage(2), hintCooldownForStage(3)) : 0)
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
  const [lostLife, setLostLife] = useState<number>()
  const [completionWave, setCompletionWave] = useState<NonNullable<ReturnType<typeof sudokuCompletionWave>> & { id: number }>()
  const completionWaveId = useRef(0)
  const started = useRef<number | undefined>(undefined)
  const touched = useRef(init.initialState !== undefined || initialSave.completed || initialSave.lives === 0)
  const reported = useRef(false)
  const disposed = useRef(false)
  const checkpointChain = useRef<Promise<void>>(Promise.resolve())
  const press = useRef<{ pointer: number; x: number; y: number; timer: ReturnType<typeof setTimeout>; skipClick: boolean } | null>(null)
  const pageRef = useRef<HTMLElement>(null)
  const headerRef = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)

  const gameOver = save.lives === 0
  const finished = save.completed || gameOver
  const hintsUsed = save.hintsUsed ?? 0
  const share = useMemo(() => makeShareCode(init, level), [init, level])

  useEffect(() => {
    if (!completionWave) return
    const timer = setTimeout(() => setCompletionWave(undefined), completionWave.durationMs)
    return () => clearTimeout(timer)
  }, [completionWave])

  useEffect(() => {
    if (!paused) return
    setCompletionWave(undefined)
  }, [paused])

  useEffect(() => () => {
    if (press.current) clearTimeout(press.current.timer)
  }, [])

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
    const boardTop = boardRef.current?.querySelector('.board')?.getBoundingClientRect().top
    const controlsTop = page.querySelector('.play-controls .number-pad')?.getBoundingClientRect().top
    const boundary = Math.min(boardTop ?? Infinity, controlsTop ?? Infinity)
    return Number.isFinite(boundary) ? Math.max(0, boundary) : undefined
  }

  function takeElapsed() {
    const now = Date.now()
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || current.completed || current.lives === 0) return current.elapsedMs
    if (started.current === undefined) { started.current = now; return current.elapsedMs }
    const elapsed = Math.min(maxElapsedMs, current.elapsedMs + Math.max(0, now - started.current))
    started.current = now
    return elapsed
  }

  function queueCheckpoint(): Promise<void> {
    if (!isGameplay || disposed.current) return Promise.resolve()
    const current = saveRef.current
    if (!touched.current && !current.completed && current.lives !== 0) return Promise.resolve()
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

  function commit(next: SudokuSave) {
    const withAids: SudokuSave = { ...next, aids: aidsFor(init, preferences, level) }
    const ended = withAids.completed || withAids.lives === 0
    const saveWithLifecycle: SudokuSave = { ...withAids, ended, resumable: !ended }
    saveRef.current = saveWithLifecycle
    setSave(saveWithLifecycle)
    setClockMs(saveWithLifecycle.elapsedMs)
    if (ended) started.current = undefined
    return queueCheckpoint()
  }

  function snapshot(next: SudokuSave, completedNow?: boolean) {
    const now = Date.now()
    const current = saveRef.current
    const elapsedMs = pausedRef.current || current.completed || current.lives === 0
      ? current.elapsedMs : current.elapsedMs + Math.max(0, now - (started.current ?? now))
    started.current = now
    setClockMs(elapsedMs)
    if (completedNow !== undefined && !init.reader && !init.reducedMotion) {
      const before = current.board.entries
      const after = next.board.entries
      if (after.some((digit, cell) => digit !== before[cell])) {
        const wave = sudokuCompletionWave(before, after, diagonal, completedNow)
        if (wave) setCompletionWave({ ...wave, id: ++completionWaveId.current })
      }
    }
    return commit({ ...next, elapsedMs })
  }

  function checkpoint() {
    if (!isGameplay || pausedRef.current || saveRef.current.completed || saveRef.current.lives === 0)
      return Promise.resolve()
    return commit({ ...saveRef.current, elapsedMs: takeElapsed() })
  }

  function persistHintState(nextHint: Hint | undefined, open: boolean, extras: Partial<SudokuSave> = {}) {
    const next: SudokuSave = { ...saveRef.current, ...extras, hintState: hintStateFrom(nextHint?.stage ? nextHint : undefined, open) }
    if (next.hintState === undefined) delete next.hintState
    return snapshot(next)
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

  function dismissHint() {
    setHintOpen(false)
    focusHintTrigger()
    if (!hint?.stage) { setHint(undefined); return }
    // Closing never evaluates or clears the original deduction. It stays stored
    // with its progression so the next Hint press can evaluate it against the
    // current board (reopen immediately if still relevant, otherwise request a
    // new hint while respecting the remaining cooldown).
    void persistHintState(hint, false)
  }
  dismissHintRef.current = dismissHint

  function clearHint() {
    setHintOpen(false)
    setHint(undefined)
  }

  function resetInput() {
    if (!isGameplay || pausedRef.current || finished) return
    setCompletionWave(undefined)
    clearHint()
    setLostLife(undefined)
    setLockedDigit(0)
    select(Math.max(givens.indexOf(0), 0))
    touched.current = true
    const reset = resetSudokuInput(saveRef.current, givens)
    delete reset.hintState
    void snapshot(reset)
  }

  /**
   * Save a board change without closing, replacing or revalidating the hint.
   * While a hint is open (or dismissed for later evaluation), player moves never
   * alter the original deduction, progression or cooldown. Only Reset, puzzle
   * completion, Auto Solve and the next Hint evaluation may clear it. Ephemeral
   * conflict/no-solution/no-hint messages also stay while open. Completion still
   * follows the normal result-sheet path.
   */
  function saveBoard(board: Board, clearHintState = false) {
    const current = saveRef.current
    if (board === current.board) return
    const entriesChanged = board.entries !== current.board.entries
    const completed = boardRules.verify(givens, board.entries)
    let dropHint = clearHintState || completed || (!hint && Boolean(current.hintState))
    // A closed ephemeral message is not kept; an open one stays until dismissed.
    if (hint && !hint.stage && !hintOpen) dropHint = true
    if (hint && dropHint) clearHint()
    if (entriesChanged) setLostLife(undefined)
    if (!note && lockedDigit && digitUsedUp(board.entries, lockedDigit)) setLockedDigit(0)
    touched.current = true
    const next: SudokuSave = {
      ...current, board, undo: [...current.undo, current.board].slice(-40), redo: [],
      completed, completedAt: completed ? Date.now() : undefined,
    }
    if (dropHint) delete next.hintState
    else if (hint?.stage) next.hintState = hintStateFrom(hint, hintOpen)
    else delete next.hintState
    void snapshot(next, completed && !current.completed)
  }

  function move(digit: number, cell = selected) {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || finished || current.completed || current.lives === 0 || givens[cell]) return
    const board = current.board
    if (digit && !note && digitUsedUp(board.entries, digit)) return
    if (digit && !note && current.lives !== undefined && solution && digit !== solution[cell]) {
      const lives = current.lives - 1
      setLostLife(lives || undefined)
      touched.current = true
      void snapshot({ ...current, lives })
      return
    }
    saveBoard(boardRules.apply(givens, board, { cell, digit, note, autoNoteDeletion: preferences.autoNoteDeletion }))
  }

  function autoNotes() {
    if (!isGameplay || pausedRef.current || finished) return
    const board = saveRef.current.board
    const notes = candidateMasks(board.entries, diagonal)
    if (notes.some((mask, cell) => mask !== board.notes[cell])) saveBoard({ ...board, notes })
  }

  function startPress(event: ReactPointerEvent<HTMLButtonElement>, digit: number) {
    if (!event.isPrimary || event.button !== 0) return
    if (press.current) clearTimeout(press.current.timer)
    const gesture = { pointer: event.pointerId, x: event.clientX, y: event.clientY, skipClick: false,
      timer: setTimeout(() => { gesture.skipClick = true; setLockedDigit(digit) }, 450) }
    press.current = gesture
  }

  function stopPress(event: ReactPointerEvent<HTMLButtonElement>) {
    if (press.current?.pointer === event.pointerId) clearTimeout(press.current.timer)
  }

  function movePress(event: ReactPointerEvent<HTMLButtonElement>) {
    const gesture = press.current
    if (gesture?.pointer === event.pointerId && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) > 12) {
      gesture.skipClick = true
      stopPress(event)
    }
  }

  function history(direction: 'undo' | 'redo') {
    if (!isGameplay || pausedRef.current || finished) return
    const current = saveRef.current
    const source = current[direction]
    const board = source.at(-1)
    if (!board) return
    const completed = boardRules.verify(givens, board.entries)
    setLostLife(undefined)
    let dropHint = completed || Boolean(!hint && current.hintState)
    if (hint && !hint.stage && !hintOpen) dropHint = true
    if (hint && dropHint) clearHint()
    if (!note && lockedDigit && digitUsedUp(board.entries, lockedDigit)) setLockedDigit(0)
    const other = direction === 'undo' ? 'redo' : 'undo'
    touched.current = true
    const next: SudokuSave = {
      ...current, board, [direction]: source.slice(0, -1), [other]: [...current[other], current.board].slice(-40),
      completed, completedAt: completed ? Date.now() : undefined,
    }
    if (dropHint) delete next.hintState
    else if (hint?.stage) next.hintState = hintStateFrom(hint, hintOpen)
    else delete next.hintState
    void snapshot(next, completed && !current.completed)
  }

  function autoSolve() {
    if (!isGameplay || pausedRef.current || finished || !init.testMode) return
    const result = validate(givens, 65_000, diagonal)
    if (result.kind !== 'unique') return
    saveBoard({ ...saveRef.current.board, entries: [...result.solution] })
  }

  function hintCooldownActive(current: SudokuSave, now = Date.now()) {
    return (current.hintCooldownPausedAt !== undefined
      ? hintCooldownRemainingWhilePaused(current)
      : hintCooldownRemaining(current, now)) > 0
  }

  function handleHintTrigger() {
    if (!isGameplay || pausedRef.current || finished || !showHints) return
    const current = saveRef.current
    const now = Date.now()
    const coolingDown = hintCooldownActive(current, now)
    if (hint) {
      if (hintOpen) {
        // The panel is already visible: always draw attention back to it. The
        // gameplay Hint button never advances, evaluates, closes or shakes
        // while the panel is open.
        setHintPanelGlow(value => value + 1)
        return
      }
      if (hint.stage) {
        // Evaluate the previous deduction against the current board. Still
        // relevant (including partially applied) reopens the same stage for
        // free; fully applied or no longer relevant requests a new hint, which
        // then respects the remaining cooldown.
        const progress = hintStepProgress(
          hint.step, current.board.entries, current.board.notes, diagonal, hint.originEntries)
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
    const board = current.board.entries
    const bad = conflicts(board, diagonal)
    if (bad.size) {
      showHint({ kind: 'conflict', message: 'Check the highlighted conflict before requesting a hint.', cells: [...bad] })
      return
    }
    const result = validate(board, 5_000, diagonal)
    if (result.kind === 'unsolvable') {
      showHint({ kind: 'unsolvable', message: 'The current entries cannot lead to a solution. Try undoing a move.' })
      return
    }
    const step = logicalHint(board, [], diagonal)
    if (!step) {
      showHint({ kind: 'none', message: 'No supported logical deduction was found for this board.' })
      return
    }
    const revealNow = Date.now()
    const nextHint: Hint = {
      step, stage: 1, revealed: 1, originEntries: [...board], originExcluded: [],
    }
    setHintNow(revealNow)
    setHintCooldownDuration(hintCooldownForStage(1))
    showHint(nextHint)
    touched.current = true
    void persistHintState(nextHint, true, {
      hintsUsed: (current.hintsUsed ?? 0) + 1, hintCooldownUntil: revealNow + hintCooldownForStage(1),
    })
  }

  function advanceHint() {
    if (!isGameplay || pausedRef.current || finished || !hint?.stage || hint.revealed >= 3) return false
    const current = saveRef.current
    const now = Date.now()
    if (hintCooldownActive(current, now)) return false
    const nextStage = hint.revealed === 1 ? 2 : 3
    const nextHint: Hint = { ...hint, stage: nextStage, revealed: nextStage }
    setHint(nextHint)
    setHintNow(now)
    setHintCooldownDuration(hintCooldownForStage(nextStage))
    touched.current = true
    void persistHintState(nextHint, hintOpen, {
      hintsUsed: (current.hintsUsed ?? 0) + 1,
      hintCooldownUntil: now + hintCooldownForStage(nextStage),
    })
    return true
  }

  /** Revisit an already revealed stage without touching the cooldown or usage. */
  function viewHintStage(stage: number) {
    if (!hint?.stage || stage < 1 || stage > hint.revealed || stage === hint.stage) return
    const nextHint: Hint = { ...hint, stage: stage as 1 | 2 | 3 }
    setHint(nextHint)
    void persistHintState(nextHint, hintOpen)
  }

  /** Process platform hint panel intents. Stage bounds, cooldown and saves stay here. */
  function handleHintAction(action: RuntimeHintAction) {
    if (action === 'close') {
      if (hintOpenRef.current && hintRef.current) dismissHintRef.current()
      return
    }
    if (!isGameplay || pausedRef.current || finished || !hintOpenRef.current) return
    const current = hintRef.current
    if (!current?.stage) return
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

  function selectCell(cell: number) {
    select(cell)
  }

  function pauseGame() {
    if (!isGameplay || pausedRef.current || finished) return
    const now = Date.now()
    const elapsedMs = takeElapsed()
    const pausedSave = pauseHintCooldown({ ...saveRef.current, elapsedMs }, now)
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
    const resumed = resumeHintCooldown(saveRef.current, now)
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
      window.requestAnimationFrame(() => boardRef.current?.querySelector<HTMLButtonElement>('button[tabindex="0"]')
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
    if (press.current) clearTimeout(press.current.timer)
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
        if (pausedRef.current) resumeGame()
        else pauseGame()
      } else if (event.key === 'Escape') {
        event.preventDefault()
        // With a hint open, Escape dismisses only the hint. Focus can be in the
        // platform panel (handled there) or back in the gameplay document.
        if (hintOpenRef.current && hintRef.current && !pausedRef.current &&
            !(saveRef.current.completed || saveRef.current.lives === 0)) {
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
    if (save.completed && completionWave) return
    reported.current = true
    void queueCheckpoint()
    const final = saveRef.current
    const title = gameOver
      ? t(challengeMode ? 'Challenge failed' : 'Out of lives')
      : challengeMode ? t('Daily challenge completed') : t('Puzzle solved!')
    client.result({
      title,
      primary: final.elapsedMs,
      metrics: [
        ...(showHints ? [{ label: t('Hints used'), value: hintsUsed }] : []),
        ...(lifeLimit ? [{ label: t('Lives left'), value: final.lives ?? 0 }] : []),
      ].slice(0, 4),
      celebrate: final.completed,
      ranked: final.completed,
      ...(init.allowNewGame && !init.challenge && !init.replay && !level.pack ? { newGame: true } : {}),
    })
  }, [isGameplay, finished, save.completed, save.elapsedMs, save.lives, completionWave, gameOver,
    challengeMode, showHints, hintsUsed, lifeLimit, init, level, client])

  const hintCells = hint
    ? hint.stage && hint.stage > 1
      ? new Set([...(hint.step.patternCells ?? []), ...hint.step.updates.map(update => update.index)])
      : hint.cells ? new Set(hint.cells) : undefined
    : undefined
  const hintCandidates = hint?.stage && hint.stage > 1
    ? hint.step.updates.flatMap(update => update.eliminatedCandidate
      ? [{ index: update.index, candidate: update.eliminatedCandidate }] : [])
    : undefined
  const visibleHint = showHints && !finished ? hint : undefined
  const panelVisible = Boolean(hintOpen && visibleHint)
  function hintStageBody(step: LogicalStep, stage: 1 | 2 | 3) {
    const { row, column } = sudokuGeometry(size)
    const cellText = (index: number) =>
      t('row {row}, column {column}', { row: row(index) + 1, column: column(index) + 1 })
    return stage === 3
      ? step.updates.map(({ index, filledValue, eliminatedCandidate }) => filledValue
        ? t('Place {digit} in {cell}.', { digit: filledValue, cell: cellText(index) })
        : t('Eliminate {digit} from {cell}.', { digit: eliminatedCandidate!, cell: cellText(index) })).join(' ')
      : stage === 1
        ? stepExplanation(t, step) ?? t('Look for this pattern on the board.')
        : t('Look at the highlighted cells on the board.')
  }
  const hintView = visibleHint ? (() => {
    if (!visibleHint.stage) {
      return {
        title: t(hintErrorTitles[visibleHint.kind ?? 'none']),
        body: t(visibleHint.message),
        step: undefined as 1 | 2 | 3 | undefined,
        revealedStep: undefined as 1 | 2 | 3 | undefined,
      }
    }
    const { stage, step, revealed } = visibleHint
    return {
      title: technique(t, step),
      body: hintStageBody(step, stage),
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
      const staged = Boolean(visibleHint.stage)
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
  const labels = init.platformLabels
  const packArt = chapter?.background ?? chapter?.cover
  const subtitle = [
    challengeMode ? t('Daily challenge') : pack ? packTitle(init, pack) : t('Quick Play'),
    ...(pack && !challengeMode ? [levelTitle(init, level)] : []),
    t(level.difficulty),
    ...(size === 6 ? [t('Mini Sudoku')] : []),
    ...(save.lives !== undefined ? [t('{count, plural, one {# life remaining} other {# lives remaining}}', { count: save.lives })] : []),
  ].join(' · ')
  const disabled = !isGameplay || paused || finished || solving
  function handleNumber(digit: number) {
    if (press.current) clearTimeout(press.current.timer)
    press.current = null
    setLockedDigit(0)
    if (lockedDigit !== digit) move(digit)
  }

  return <section ref={pageRef} className={'cds cds-gameplay-page play-page sudoku-play' + (pack ? ` pack-play pack-${chapter?.theme ?? packTheme(pack)}` : '')}
    aria-labelledby="sudoku-title">
    {packArt && <img className="pack-play-art" alt="" src={packArt}/>}
    <div ref={headerRef} className="sudoku-header-region"
      aria-hidden={panelVisible || undefined} inert={panelVisible || undefined}>
      <GameplayHeader titleId="sudoku-title" title={t('Sudoku')} subtitle={subtitle}
        timeMs={showTimer ? clockMs : undefined} labels={labels} locale={init.locale}/>
    </div>
    <div className="play-layout" data-finished={finished || undefined}>
      <div className="board-wrap" ref={boardRef}>
        <Grid entries={save.board.entries} notes={save.board.notes} givens={givens} selected={selected}
          select={selectCell}
          enter={digit => move(digit)}
          activate={cell => {
            if (disabled) return
            select(cell)
            if (lockedDigit) move(lockedDigit, cell)
          }}
          highlightedDigit={lockedDigit || save.board.entries[selected]} heldDigit={lockedDigit}
          hintCells={hintCells} hintCandidates={hintCandidates}
          errors={preferences.mistakes ? conflicts(save.board.entries, diagonal) : undefined}
          diagonal={diagonal} disabled={!isGameplay || finished}
          completionWave={completionWave} translate={t}/>
      </div>
      {isGameplay && <div className="play-controls">
        <div className="number-pad" data-size={size} aria-label={t('Digits')}>
          {Array.from({ length: size }, (_, index) => {
            const digit = index + 1
            return <button key={digit} type="button" className="cds-button cds-button--primary sudoku-number" disabled={finished || paused || (!note && digitUsedUp(save.board.entries, digit))}
              aria-pressed={lockedDigit === digit} onPointerDown={event => startPress(event, digit)}
              onPointerUp={stopPress} onPointerCancel={stopPress} onPointerLeave={stopPress} onPointerMove={movePress}
              onContextMenu={event => event.preventDefault()} onClick={event => {
                const skipClick = event.detail > 0 && press.current?.skipClick
                if (press.current) clearTimeout(press.current.timer)
                press.current = null
                if (skipClick) return
                handleNumber(digit)
              }}>{digit}</button>
          })}
        </div>
        <div className="tools">
          <button type="button" className="cds-button cds-button--compact sudoku-tool" disabled={finished || paused || !save.undo.length} onClick={() => history('undo')}>
            <Undo2 size={18}/> {t('Undo')}
          </button>
          <button type="button" className="cds-button cds-button--compact sudoku-tool" disabled={finished || paused || !save.redo.length} onClick={() => history('redo')}>
            <Redo2 size={18}/> {t('Redo')}
          </button>
          <button type="button" className="cds-button cds-button--compact sudoku-tool" disabled={finished || paused} aria-pressed={note} onClick={() => {
            if (note && lockedDigit && digitUsedUp(save.board.entries, lockedDigit)) setLockedDigit(0)
            setNote(!note)
          }}><Pencil size={18}/> {t('Notes')}</button>
          {showAutoNotes && <button type="button" className="cds-button cds-button--compact sudoku-tool" disabled={finished || paused} onClick={autoNotes}>
            <Pencil size={18}/> {t('Auto notes')}</button>}
          <button type="button" className="cds-button cds-button--compact sudoku-tool" disabled={finished || paused} onClick={() => { setLockedDigit(0); move(0) }}>
            <Eraser size={18}/> {t('Erase')}</button>
          {showHints && <StrategicHintTrigger labels={labels} id={hintTriggerId}
            className="cds-button--compact sudoku-tool sudoku-hint-tool" open={panelVisible} hasHint={Boolean(hint)}
            step={hint?.stage} coolingDown={hintCoolingDown} cooldownRemainingMs={hintCooldown}
            cooldownDurationMs={hintCooldownDuration}
            disabled={finished || paused || solving} ariaDisabled={hintUnavailable}
            shakeKey={hintTriggerShake} onClick={handleHintTrigger}/>}
        </div>
        {lostLife !== undefined && <p role="status" className="error">
          {t('Wrong digit. {count, plural, one {# life} other {# lives}} left.', { count: lostLife })}
        </p>}
      </div>}
    </div>
  </section>
})
