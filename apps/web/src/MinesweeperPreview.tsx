import type { CSSProperties } from 'react'
import { adjacentMines, applyMinesweeperMove, initialMinesweeperState, neighbors } from '../../../packages/game-minesweeper/src/rules.js'
import { quickMinesweeper, quickPlayVersion } from '../../../packages/game-minesweeper/src/contracts.js'
import type { MinesweeperContent, MinesweeperLevel, MinesweeperSave } from '../../../packages/game-minesweeper/src/types.js'
import './minesweeper.css'

function Puffin() {
  return <svg className="minesweeper-puffin" viewBox="0 0 120 120" role="img" aria-label="Puffin">
    <path className="puffin-foot" d="M49 102l-8 10h18l-4-10M70 102l7 10H60l4-10"/>
    <ellipse className="puffin-body" cx="59" cy="70" rx="31" ry="35"/>
    <ellipse className="puffin-belly" cx="59" cy="76" rx="20" ry="25"/>
    <circle className="puffin-head" cx="58" cy="39" r="24"/>
    <path className="puffin-cheek" d="M76 35c8 1 12 6 11 12-5 1-9-1-12-5-2-3-2-6 1-7Z"/>
    <path className="puffin-beak" d="M74 37c12-1 22 4 25 11-7 5-17 7-27 5-4-1-6-4-5-8 1-4 3-7 7-8Z"/>
    <path className="puffin-beak-line" d="M77 48c6 1 12 0 17-2"/>
    <circle className="puffin-eye-ring" cx="66" cy="32" r="6"/>
    <circle className="puffin-eye" cx="66" cy="32" r="3"/>
    <path className="puffin-wing" d="M33 62c-7 8-8 20-1 29 8-3 13-9 15-18 1-6-1-11-5-14-3-2-6-1-9 3Z"/>
    <path className="puffin-mine" d="M27 89a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z"/>
    <path className="puffin-fuse" d="M29 89c-2-5 1-8 5-9"/>
  </svg>
}
function sampleView(level: MinesweeperLevel) {
  const content = level.content
  const difficulty = (['easy', 'medium', 'hard', 'extreme', 'genius'] as const)
    .find(value => value === level.difficulty?.toLowerCase()) ?? 'easy'
  let state = initialMinesweeperState()
  const first = Math.floor(content.height / 2) * content.width + Math.floor(content.width / 2)
  try {
    state = applyMinesweeperMove(content, level.seed ?? 'preview', quickPlayVersion, difficulty, state,
      { kind: 'reveal', cell: first })
    const flagged = [...state.mines].filter(cell => neighbors(content, cell).some(neighbour =>
      state.revealed.has(neighbour) && adjacentMines(state.mines, content, neighbour) > 0)).slice(0, 2)
    for (const cell of flagged) {
      state = applyMinesweeperMove(content, level.seed ?? 'preview', quickPlayVersion, difficulty, state,
        { kind: 'flag', cell })
    }
  } catch { /* The preview is decorative; a fallback partial board is fine. */ }
  return state
}

export function MinesweeperPreview({ level, attempt, thumbnail = false }: {
  level?: MinesweeperLevel
  attempt?: MinesweeperSave
  thumbnail?: boolean
}) {
  const source = level ?? quickMinesweeper('preview', 'easy', quickPlayVersion)
  const content: MinesweeperContent = source.content
  const view = attempt
    ? { mines: new Set(attempt.mines), revealed: new Set(attempt.revealed), flags: new Set(attempt.flags),
        exploded: attempt.exploded, won: attempt.won }
    : (() => {
        const state = sampleView(source)
        return { mines: state.mines, revealed: state.revealed, flags: state.flags,
          exploded: state.exploded, won: state.won }
      })()
  return <div className={'minesweeper-preview' + (thumbnail ? ' is-thumbnail' : '')} aria-hidden="true"
    style={{ '--ms-preview-columns': content.width } as CSSProperties}>
    <div className="minesweeper-preview-board">
      {Array.from({ length: content.width * content.height }, (_, cell) => {
        const mine = view.mines.has(cell)
        const revealed = view.revealed.has(cell)
        const flagged = view.flags.has(cell) || (view.won && mine && !revealed)
        const lost = view.exploded !== null
        const number = revealed && !mine ? adjacentMines(view.mines, content, cell) : undefined
        const showMine = mine && (revealed || lost)
        return <span key={cell} className="minesweeper-preview-cell"
          data-revealed={revealed || showMine}
          data-mine={showMine}
          data-flag={flagged}
          data-count={number || undefined}>
          {flagged && !showMine ? <span className="minesweeper-preview-flag"/> : null}
          {showMine ? <span className="minesweeper-preview-mine"/> : null}
          {!flagged && !showMine && number ? number : null}
        </span>
      })}
    </div>
    {!thumbnail && <Puffin/>}
  </div>
}
