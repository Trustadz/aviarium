import {
  parseSokobanContent, sokobanBoard, sokobanColumn, sokobanReplay, sokobanRow,
  type SokobanContent,
} from '../../../packages/game-sokoban/src/board.js'
import { quickSokoban, type SokobanLevel, type SokobanSave } from '../../../packages/game-sokoban/src/contracts.js'
import galah from './art/sokoban/galah-right-idle.svg'
import './sokoban.css'

const fallback = quickSokoban('preview', 'Easy')

export function SokobanPreview({ level, attempt, thumbnail = false }: {
  level?: SokobanLevel
  attempt?: SokobanSave
  thumbnail?: boolean
}) {
  const content = level?.content ?? fallback.content
  const board = sokobanBoard(parseSokobanContent(content))
  let eggs = board.boxes
  let player = board.player
  if (attempt?.history.length) {
    try {
      const state = sokobanReplay(board, attempt.history).state
      eggs = state.boxes
      player = state.player
    } catch { /* Fall back to the starting position. */ }
  }
  if (thumbnail) return <div className="sokoban-preview sokoban-theme is-thumbnail" aria-hidden="true">
    <img className="sokoban-preview-mascot" src={galah} alt=""/>
  </div>
  const view = { x: 0, y: 0, width: content.width, height: content.height }
  return <div className="sokoban-preview sokoban-theme" aria-hidden="true"
    style={{ aspectRatio: content.width + ' / ' + content.height }}>
    <svg viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} preserveAspectRatio="xMidYMid slice">
      {Array.from({ length: content.width * content.height }, (_, cell) => {
        if (board.walls.has(cell)) return null
        const x = sokobanColumn(cell, content.width)
        const y = sokobanRow(cell, content.width)
        return <g key={cell}>
          <rect className="sk-preview-floor" x={x + .01} y={y + .01} width={.98} height={.98}/>
          {board.targets.has(cell) && <g>
            <ellipse className="sk-preview-nest-shadow" cx={x + .5} cy={y + .61} rx={.34} ry={.2}/>
            <ellipse className="sk-preview-nest" cx={x + .5} cy={y + .57} rx={.26} ry={.11}/>
          </g>}
        </g>
      })}
      {eggs.map(egg => {
        const x = sokobanColumn(egg, content.width)
        const y = sokobanRow(egg, content.width)
        return <g key={'egg-' + egg}>
          <ellipse className="sk-preview-egg-shadow" cx={x + .5} cy={y + .79} rx={.22} ry={.05}/>
          <path className="sk-preview-egg"
            d={`M${x + .5} ${y + .26}c-.14 0-.25 .23-.25 .36a.25 .25 0 0 0 .5 0c0-.13-.11-.36-.25-.36z`}/>
        </g>
      })}
      <image href={galah} x={sokobanColumn(player, content.width)} y={sokobanRow(player, content.width)}
        width={1} height={1} preserveAspectRatio="xMidYMid meet"/>
    </svg>
  </div>
}
