import {
  forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react'
import { Flag, Scan } from 'lucide-react'
import type {
  RuntimeClient, RuntimeCommandAction, RuntimeInit,
} from '../../cartridge-runtime/src/index.js'
import { GameplayHeader } from '../../cartridge-design-system/src/index.js'
import { autoSolveMinesweeper } from '../src/difficulty.js'
import { difficultyLabel, levelDifficulty, quickPlayVersion } from '../src/contracts.js'
import {
  applyMinesweeperMove, areaOf, encodeMove, minesweeperTerminal, presetFor, sortedCells,
  type MinesweeperState,
} from '../src/rules.js'
import type {
  MinesweeperContent, MinesweeperLevel, MinesweeperSave,
} from '../src/types.js'
import { MinesweeperBoard, type MinesweeperView } from './MinesweeperBoard.js'
import { MinesweeperMinimap } from './MinesweeperMinimap.js'
import {
  newGameLevel, presentationFacts, shareCode as makeShareCode, translator,
} from './helpers.js'

export interface RuntimeMinesweeperHandle {
  command(action: RuntimeCommandAction): Promise<void>
  shutdown(): Promise<void>
}

interface RuntimeMinesweeperProps {
  init: RuntimeInit
  client: RuntimeClient
  level: MinesweeperLevel
  initialSave: MinesweeperSave
  onMounted: () => void
}

const maxElapsedMs = 365 * 86_400_000

function stateOf(save: MinesweeperSave): MinesweeperState {
  return {
    mines: new Set(save.mines), revealed: new Set(save.revealed), flags: new Set(save.flags),
    exploded: save.exploded, won: save.won, firstClick: save.firstClick,
  }
}

export const RuntimeMinesweeper = forwardRef<RuntimeMinesweeperHandle, RuntimeMinesweeperProps>(function RuntimeMinesweeper({
  init, client, level, initialSave, onMounted,
}, ref) {
  const isGameplay = init.mode === 'gameplay'
  const gameLevel = level
  const content = gameLevel.content as MinesweeperContent
  const t = useMemo(() => translator(init), [init])
  const [save, setSave] = useState(initialSave)
  const saveRef = useRef(save)
  saveRef.current = save
  const [cursor, setCursor] = useState(0)
  const [flagMode, setFlagMode] = useState(false)
  const [fitSize, setFitSize] = useState(30)
  const [fitMode, setFitMode] = useState(false)
  const [lastAction, setLastAction] = useState<{ cell: number; nonce: number }>()
  const [paused, setPaused] = useState(false)
  const pausedRef = useRef(paused)
  pausedRef.current = paused
  const [now, setNow] = useState(() => Date.now())
  const [announcement, setAnnouncement] = useState('')
  const [solving, setSolving] = useState(false)
  const solvingRef = useRef(solving)
  solvingRef.current = solving
  const boardWrap = useRef<HTMLDivElement>(null)
  const elapsedBase = useRef(initialSave.elapsedMs)
  const started = useRef<number | undefined>(
    init.mode === 'gameplay' && initialSave.firstClick !== null &&
      !initialSave.completed && initialSave.lives !== 0 ? Date.now() : undefined)
  const touched = useRef(init.initialState !== undefined || initialSave.completed || initialSave.lives === 0)
  const reported = useRef(false)
  const disposed = useRef(false)
  const checkpointChain = useRef<Promise<void>>(Promise.resolve())
  const blurTimer = useRef<number | undefined>(undefined)

  const terminal = minesweeperTerminal({ won: save.won, exploded: save.exploded }) || save.lives === 0
  const terminalRef = useRef(terminal)
  terminalRef.current = terminal
  const timerRunning = save.firstClick !== null && !terminal && !paused && isGameplay
  const clock = Math.min(maxElapsedMs, elapsedBase.current +
    (timerRunning && started.current !== undefined ? Math.max(0, now - started.current) : 0))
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
  const share = useMemo(() => makeShareCode(init, gameLevel), [init, gameLevel])
  const challengeMode = Boolean(init.challenge)
  const subtitle = [
    challengeMode ? t('Daily challenge') : t('Quick Play'),
    t(difficultyLabel(levelDifficulty(gameLevel))),
  ].join(' · ')
  const disabled = !isGameplay || paused || terminal || solving
  const headerLabels = useMemo(() => ({
    ...init.platformLabels,
    Score: t('Mines'),
  }), [init.platformLabels, t])

  function focusBoard() {
    boardWrap.current?.querySelector<HTMLElement>('.ms-cell[tabindex="0"]')?.focus({ preventScroll: true })
  }

  function clearBlurTimer() {
    if (blurTimer.current === undefined) return
    window.clearTimeout(blurTimer.current)
    blurTimer.current = undefined
  }

  /** Fold the live segment into the monotonic elapsed base. */
  function elapsedNow() {
    const current = Date.now()
    const active = saveRef.current.firstClick !== null && !terminalRef.current && !pausedRef.current && isGameplay
    if (active) {
      const since = started.current ?? current
      elapsedBase.current = Math.min(maxElapsedMs,
        elapsedBase.current + Math.max(0, current - since))
    }
    started.current = current
    return elapsedBase.current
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

  function commit(next: MinesweeperSave) {
    const ended = next.completed || next.lives === 0
    const saveWithLifecycle: MinesweeperSave = { ...next, ended, resumable: !ended }
    saveRef.current = saveWithLifecycle
    elapsedBase.current = saveWithLifecycle.elapsedMs
    setSave(saveWithLifecycle)
    setNow(Date.now())
    if (ended) started.current = undefined
    return queueCheckpoint()
  }

  function checkpoint() {
    if (!isGameplay || pausedRef.current || terminalRef.current) return Promise.resolve()
    if (saveRef.current.firstClick === null) { started.current = Date.now(); return Promise.resolve() }
    const elapsedMs = elapsedNow()
    const next = { ...saveRef.current, elapsedMs }
    saveRef.current = next
    elapsedBase.current = elapsedMs
    return queueCheckpoint()
  }

  function pauseGame() {
    if (!isGameplay || pausedRef.current || terminalRef.current) return
    const elapsedMs = saveRef.current.firstClick === null
      ? saveRef.current.elapsedMs : elapsedNow()
    const next = { ...saveRef.current, elapsedMs }
    saveRef.current = next
    elapsedBase.current = elapsedMs
    pausedRef.current = true
    setPaused(true)
    setNow(Date.now())
    started.current = undefined
    void queueCheckpoint()
  }

  function resumeGame() {
    if (!isGameplay || !pausedRef.current) return
    pausedRef.current = false
    setPaused(false)
    started.current = Date.now()
    setNow(Date.now())
    window.requestAnimationFrame(focusBoard)
  }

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

  useEffect(() => {
    if (!timerRunning) return
    setNow(Date.now())
    const interval = window.setInterval(() => {
      setNow(Date.now())
      void checkpoint()
    }, 1000)
    return () => window.clearInterval(interval)
    // checkpoint reads refs; the effect follows the active timer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [timerRunning])

  useEffect(() => {
    if (!isGameplay) return
    // A pointer click on platform chrome blurs the runtime iframe. Defer the
    // window-blur pause so a platform command (pause, share, Auto Solve or
    // leave) can cancel it; a real window blur has no such command and pauses.
    const hidden = () => {
      clearBlurTimer()
      blurTimer.current = window.setTimeout(() => {
        blurTimer.current = undefined
        if (!terminalRef.current && !pausedRef.current) client.controlRequest('pause')
      }, 100)
    }
    const visible = () => clearBlurTimer()
    window.addEventListener('blur', hidden)
    window.addEventListener('focus', visible)
    return () => {
      clearBlurTimer()
      window.removeEventListener('blur', hidden)
      window.removeEventListener('focus', visible)
    }
  }, [client, isGameplay])

  useEffect(() => {
    const pagehide = () => {
      if (!isGameplay || disposed.current || terminalRef.current || pausedRef.current) return
      if (saveRef.current.firstClick === null) return
      const elapsedMs = elapsedNow()
      saveRef.current = { ...saveRef.current, elapsedMs }
      elapsedBase.current = elapsedMs
      void queueCheckpoint()
    }
    window.addEventListener('pagehide', pagehide)
    return () => window.removeEventListener('pagehide', pagehide)
    // checkpoint reads refs; pagehide only saves the active segment.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, isGameplay])

  function act(kind: 'reveal' | 'flag' | 'chord', cell: number) {
    const current = saveRef.current
    if (!isGameplay || pausedRef.current || solvingRef.current ||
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
    touched.current = true
    setAnnouncement(nextState.won ? t('Board cleared!')
      : nextState.exploded !== null ? t('Mine hit!')
        : t('Row {row}, column {column}', { row: Math.floor(cell / content.width) + 1, column: cell % content.width + 1 }))
    void commit(next)
    setLastAction({ cell, nonce: Date.now() })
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

  function boardKey(event: ReactKeyboardEvent<HTMLDivElement>, cell: number) {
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

  function autoSolve() {
    if (!isGameplay || pausedRef.current || solvingRef.current || terminalRef.current || !init.testMode) return
    const current = saveRef.current
    const elapsedMs = current.firstClick !== null ? elapsedNow() : current.elapsedMs
    const solved = autoSolveMinesweeper(content, gameLevel.seed ?? gameLevel.id,
      gameLevel.generatorVersion ?? quickPlayVersion, current.difficulty, stateOf(current))
    if (!solved.state.won) {
      client.error('test_completion_failed', 'test_completion_unavailable')
      return
    }
    setSolving(true)
    solvingRef.current = true
    try {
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
      touched.current = true
      void commit(next)
      setLastAction({ cell: solved.state.firstClick ?? 0, nonce: Date.now() })
    } finally {
      setSolving(false)
      solvingRef.current = false
    }
  }

  function requestShare() {
    if (share) client.share({ kind: 'seed', code: share })
    else client.error('share_unavailable', 'share_unavailable')
  }

  async function requestNewGame() {
    if (!isGameplay || !init.allowNewGame || init.challenge || init.replay || solvingRef.current) return
    setSolving(true)
    solvingRef.current = true
    try {
      const next = newGameLevel(init, gameLevel)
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
    clearBlurTimer()
    disposed.current = true
  }

  async function shutdown() {
    if (isGameplay && !disposed.current) {
      const current = saveRef.current
      if (!pausedRef.current && !current.completed && current.lives !== 0 && current.firstClick !== null) {
        const elapsedMs = elapsedNow()
        saveRef.current = { ...current, elapsedMs }
        elapsedBase.current = elapsedMs
      }
      await queueCheckpoint()
    }
    cleanup()
  }

  useImperativeHandle(ref, () => ({
    async command(action) {
      clearBlurTimer()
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
    const active = isGameplay && !terminal
    const shareAvailable = (init.mode === 'gameplay' || init.mode === 'review') &&
      init.capabilities.seedSharing && Boolean(share)
    client.status({
      back: true,
      autoSolve: Boolean(init.testMode) && active && !paused && !solving,
      reset: false,
      share: shareAvailable,
      pauseResume: active && !solving,
    }, terminal)
  }, [client, init, isGameplay, terminal, paused, solving, share])

  useEffect(() => {
    const handlePointer = () => { clearBlurTimer(); document.body.dataset.input = 'pointer' }
    window.addEventListener('pointerdown', handlePointer, true)
    return () => window.removeEventListener('pointerdown', handlePointer, true)
  }, [])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      clearBlurTimer()
      document.body.dataset.input = 'keyboard'
      if (event.defaultPrevented || event.repeat || event.metaKey || event.ctrlKey || event.altKey) return
      const key = event.key.toLowerCase()
      if (key === 'p') {
        event.preventDefault()
        if (isGameplay && !terminalRef.current && !solvingRef.current)
          client.controlRequest(pausedRef.current ? 'resume' : 'pause')
      } else if (event.key === 'Escape') {
        event.preventDefault()
        client.controlRequest('back')
      }
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [client, isGameplay])

  useEffect(() => {
    onMounted()
    // The initial terminal state is reported by the result effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => () => cleanup(), [])

  useEffect(() => {
    if (!isGameplay || !terminal || reported.current) return
    const delay = save.won ? 220 : 320
    const timer = window.setTimeout(() => {
      if (disposed.current || reported.current) return
      reported.current = true
      const final = saveRef.current
      void (async () => {
        await queueCheckpoint()
        if (disposed.current) return
        client.result({
          title: final.won ? t('Board cleared!') : t('Mine hit!'),
          primary: final.elapsedMs,
          celebrate: final.won,
          ranked: final.won,
          ...(init.allowNewGame && !init.challenge && !init.replay ? { newGame: true } : {}),
        })
      })()
    }, delay)
    return () => window.clearTimeout(timer)
  }, [client, init, isGameplay, terminal, save.won])

  return <section className="cds cds-gameplay-page play-page minesweeper-play"
    aria-labelledby="minesweeper-title" data-finished={terminal || undefined}>
    <GameplayHeader titleId="minesweeper-title" title={t('Minesweeper')} subtitle={subtitle}
      timeMs={clock} score={content.mineCount - save.flags.length}
      labels={headerLabels} locale={init.locale}/>
    <div ref={boardWrap} className="minesweeper-board-wrap">
      <MinesweeperBoard content={content} view={view} cursor={cursor} cellSize={cellSize}
        label={t('Minesweeper board')} flagMode={flagMode} disabled={disabled}
        translate={t} autoFocus
        onPrimary={primary} onSecondary={secondary} onCursor={setCursor} onKeyDown={boardKey}/>
    </div>
    <div className="minesweeper-controls">
      <span className="minesweeper-board-meta">{content.width} × {content.height} · {content.mineCount} {t('mines')}</span>
      <div className="minesweeper-actions">
        <button type="button" className="cds-button minesweeper-flag-mode"
          aria-pressed={flagMode} disabled={paused || terminal} onClick={() => setFlagMode(value => !value)}>
          <Flag size={16} aria-hidden="true"/> {t('Flag mode')}
        </button>
        {needsPan && <button type="button" className="cds-button"
          aria-pressed={fitMode} aria-label={t('Fit board')} title={t('Fit board')} disabled={paused}
          onClick={() => setFitMode(value => !value)}>
          <Scan size={16} aria-hidden="true"/> {t('Fit')}
        </button>}
        {showOverview && !paused && <MinesweeperMinimap content={content} view={view} wrapRef={boardWrap}
          sizeKey={cellSize} translate={t} onJump={jumpViewport}/>}
      </div>
    </div>
    <p className="visually-hidden" aria-live="polite">{announcement}</p>
  </section>
})
