import type { CSSProperties } from 'react'
import { adjacentMines, applyMinesweeperMove, initialMinesweeperState, neighbors } from '../../../packages/game-minesweeper/src/rules.js'
import { quickMinesweeper, quickPlayVersion } from '../../../packages/game-minesweeper/src/contracts.js'
import type { MinesweeperContent, MinesweeperLevel, MinesweeperSave } from '../../../packages/game-minesweeper/src/types.js'
import minesweeperMascot from './art/game-menu/mascots/minesweeper-mascot.png'
import './minesweeper.css'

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
    {!thumbnail && <img className="minesweeper-ember" src={minesweeperMascot} alt="" aria-hidden="true"/>}
  </div>
}
