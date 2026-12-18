import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { ArrowLeft, Trophy } from 'lucide-react'
import {
  quickPlayVersion, quickTwenty48, type Twenty48Level, type Twenty48Save,
} from '../../../packages/game-2048/src/contracts.js'
import { createRandom } from '../../../packages/game-2048/src/random.js'
import {
  applyMove, maxTile, noMoves, tilesFromBoard,
  type Board, type Direction, type Tile,
} from '../../../packages/game-2048/src/rules.js'
import { errorMessage } from './api.js'
import type { GamePlayerProps } from './game-web.js'
import { knownMessage, useT } from './i18n.js'
import { displayTime } from './format-time.js'
import { randomId } from './random.js'
import { handleTwenty48Key, Twenty48Board, useTwenty48Tiles } from './Twenty48Board.js'

function formatScore(value: number) {
  return new Intl.NumberFormat().format(value)
}

function initialTiles(level: Twenty48Level, save: Twenty48Save) {
  const random = createRandom(level.seed ?? '', level.generatorVersion ?? quickPlayVersion)
  let board: Board = [...level.content.start]
  for (const move of save.moves) board = applyMove(board, move as Direction, random).board
  return { tiles: tilesFromBoard(board), random }
}

export default function Twenty48({ session, level, persist, leave, launch, leaderboard, bestScore,
  challenge, replay, seedShare, reportResult, celebrateMilestone }: GamePlayerProps) {
  const t = useT()
  const gameLevel = level as Twenty48Level
  const [save, setSave] = useState(() => session.data as Twenty48Save)
  const initial = useRef<{ tiles: Tile[]; random: () => number } | undefined>(undefined)
  if (!initial.current) initial.current = initialTiles(gameLevel, save)
  const { tiles, slide } = useTwenty48Tiles(initial.current.tiles)
  const [problem, setProblem] = useState('')
  const celebrating = useRef(false)
  const reported = useRef(false)
  const boardRef = useRef<HTMLDivElement>(null)
  const saveRef = useRef(save)
  const randomRef = useRef(initial.current.random)
  const started = useRef(Date.now())
  const persistRef = useRef(persist)
  persistRef.current = persist
  const writeVersion = useRef(0)
  const reportTimer = useRef<number | undefined>(undefined)
  saveRef.current = save

  const currentBest = bestScore && bestScore > 0 ? bestScore : undefined
  const canPlayAgain = Boolean(launch) && !challenge && !replay

  function takeElapsed() {
    const now = Date.now()
    const elapsed = Math.min(365 * 86_400_000, saveRef.current.elapsedMs + Math.max(0, now - started.current))
    started.current = now
    return elapsed
  }

  function commit(next: Twenty48Save) {
    saveRef.current = next
    setSave(next)
    const version = ++writeVersion.current
    return persistRef.current(next).then(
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
    const timer = setInterval(checkpoint, 5000)
    const visibility = () => {
      if (document.hidden) checkpoint()
      else started.current = Date.now()
    }
    document.addEventListener('visibilitychange', visibility)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', visibility)
    }
    // checkpoint reads refs; the effect only needs to follow completion.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [save.completed])

  function reportFinal(final: Twenty48Save) {
    if (reported.current) return
    reported.current = true
    reportResult({
      title: t('Game over'),
      primary: final.score,
      metrics: [
        { label: t('Time'), value: final.elapsedMs, format: 'time' },
        { label: t('Highest tile'), value: maxTile(final.board) },
        { label: t('Moves'), value: final.moves.length },
      ],
      celebrate: final.score > (currentBest ?? 0),
      ranked: true,
      newGame: canPlayAgain ? playAgain : undefined,
    })
  }

  function afterMerge(delay: number | undefined, run: () => void) {
    if (delay) {
      reportTimer.current = window.setTimeout(() => {
        reportTimer.current = undefined
        run()
      }, delay)
    } else {
      run()
    }
  }

  function celebrateGoal() {
    const done = celebrateMilestone?.(t('You reached 2048!'))
    if (!done) {
      celebrating.current = false
      return
    }
    void done.catch(() => undefined).finally(() => { celebrating.current = false })
  }

  useEffect(() => {
    if (saveRef.current.completed) reportFinal(saveRef.current)
    return () => {
      if (reportTimer.current) window.clearTimeout(reportTimer.current)
    }
    // The initial saved state is the only case not triggered by a move.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function move(direction: Direction) {
    const current = saveRef.current
    if (current.completed || celebrating.current) return
    const moved = slide(direction, randomRef.current)
    if (!moved) return
    const elapsedMs = takeElapsed()
    const reached = current.reached2048At ?? (moved.reached2048 ? elapsedMs : undefined)
    const completed = noMoves(moved.board)
    const next: Twenty48Save = {
      ...current,
      board: moved.board,
      score: current.score + moved.gain,
      moves: [...current.moves, direction],
      elapsedMs,
      reached2048At: reached,
      completed,
      completedAt: completed ? Date.now() : undefined,
    }
    void commit(next)
    if (completed) {
      afterMerge(moved.mergeAnimationMs, () => reportFinal(next))
    } else if (moved.reached2048 && current.reached2048At === undefined) {
      celebrating.current = true
      afterMerge(moved.mergeAnimationMs, celebrateGoal)
    }
  }

  function keyboard(event: KeyboardEvent<HTMLElement>) {
    handleTwenty48Key(event, move)
  }

  function playAgain() {
    if (!launch) return
    return launch(quickTwenty48(randomId(), quickPlayVersion))
  }

  return <section className="play-page twenty48-play" aria-labelledby="twenty48-title" tabIndex={0}
    onKeyDown={keyboard}>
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
    <div className="twenty48-heading">
      <div><p className="eyebrow">{challenge ? t('Daily challenge') : t('Classic')}</p><h1 id="twenty48-title">2048</h1></div>
      <div className="twenty48-scores">
        <div><span>{t('Score')}</span><strong>{formatScore(save.score)}</strong></div>
        <div><span>{t('Best')}</span><strong>{currentBest === undefined ? '—' : formatScore(currentBest)}</strong></div>
      </div>
    </div>
    <div className="twenty48-board-wrap">
      <Twenty48Board boardRef={boardRef} tiles={tiles} label={t('2048 board')} move={move}/>
      <p className="twenty48-hint">{t('Use the arrow keys or swipe to move the tiles.')}</p>
      {problem && <p className="error" role="alert">{t('Save failed. {detail}', { detail: knownMessage(t, problem) })}</p>}
      {save.reached2048At !== undefined && <p className="badge twenty48-goal-badge">
        {t('2048 reached in {time}', { time: displayTime(save.reached2048At) })}</p>}
    </div>
    <p className="visually-hidden" aria-live="polite">
      {t('Score {score}. Highest tile {tile}. {moves} moves.', {
        score: formatScore(save.score), tile: maxTile(save.board), moves: save.moves.length,
      })}
    </p>
  </section>
}
