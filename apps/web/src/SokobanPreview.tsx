import {
  parseSokobanContent, sokobanBoard, sokobanColumn, sokobanReplay, sokobanRow,
  type SokobanContent,
} from '../../../packages/game-sokoban/src/board.js'
import { quickSokoban, type SokobanLevel, type SokobanSave } from '../../../packages/game-sokoban/src/contracts.js'
import sokobanMascot from './art/game-menu/mascots/sokoban-mascot.svg'
import './sokoban.css'

const fallback = quickSokoban('preview', 'Easy')

export function SokobanPreview({ level, attempt, thumbnail = false }: {
  level?: SokobanLevel
  attempt?: SokobanSave
  thumbnail?: boolean
}) {
  const content = level?.content ?? fallback.content
  const board = sokobanBoard(parseSokobanContent(content))
  let boxes = board.boxes
  let player = board.player
  if (attempt?.history.length) {
    try {
      const state = sokobanReplay(board, attempt.history).state
      boxes = state.boxes
      player = state.player
    } catch { /* Fall back to the starting position. */ }
  }
  // A 30 px saved-game thumbnail cannot show a whole 10 x 12 board. Crop a
  // four-square window around the player so boxes, targets and walls stay bold
  // and recognisable; the full preview still uses the whole board.
  const window = 4
  const playerColumn = sokobanColumn(player, content.width)
  const playerRow = sokobanRow(player, content.width)
  const startColumn = Math.max(0, Math.min(content.width - window, playerColumn - 2))
  const startRow = Math.max(0, Math.min(content.height - window, playerRow - 2))
  const view = thumbnail
    ? { x: startColumn, y: startRow, width: Math.min(window, content.width), height: Math.min(window, content.height) }
    : { x: 0, y: 0, width: content.width, height: content.height }
  return <div className={'sokoban-preview sokoban-theme' + (thumbnail ? ' is-thumbnail' : '')} aria-hidden="true"
    style={thumbnail ? undefined : { aspectRatio: content.width + ' / ' + content.height }}>
    <svg viewBox={`${view.x} ${view.y} ${view.width} ${view.height}`} preserveAspectRatio="xMidYMid slice">
      {Array.from({ length: content.width * content.height }, (_, cell) => {
        if (board.walls.has(cell)) return <rect key={cell} className="sk-preview-wall"
          x={sokobanColumn(cell, content.width) + .02} y={sokobanRow(cell, content.width) + .02}
          width={.96} height={.96} rx={.12}/>
        return <g key={cell}>
          <rect className="sk-preview-floor" x={sokobanColumn(cell, content.width) + .03}
            y={sokobanRow(cell, content.width) + .03} width={.94} height={.94} rx={.12}/>
          {board.targets.has(cell) && <g>
            <circle className="sk-preview-target"
              cx={sokobanColumn(cell, content.width) + .5} cy={sokobanRow(cell, content.width) + .5} r={.28}/>
            <circle className="sk-preview-target-core"
              cx={sokobanColumn(cell, content.width) + .5} cy={sokobanRow(cell, content.width) + .5} r={.09}/>
          </g>}
        </g>
      })}
      {boxes.map(box => <g key={'box-' + box}>
        <rect className="sk-preview-box"
          x={sokobanColumn(box, content.width) + .18} y={sokobanRow(box, content.width) + .18}
          width={.64} height={.64} rx={.08}/>
        <path className="sk-preview-box-brace"
          d={'M' + (sokobanColumn(box, content.width) + .22) + ' ' + (sokobanRow(box, content.width) + .22) +
            'L' + (sokobanColumn(box, content.width) + .78) + ' ' + (sokobanRow(box, content.width) + .78) +
            'M' + (sokobanColumn(box, content.width) + .78) + ' ' + (sokobanRow(box, content.width) + .22) +
            'L' + (sokobanColumn(box, content.width) + .22) + ' ' + (sokobanRow(box, content.width) + .78)}/>
      </g>)}
      <circle className="sk-preview-player" cx={sokobanColumn(player, content.width) + .5}
        cy={sokobanRow(player, content.width) + .5} r={.23}/>
    </svg>
    {!thumbnail && <img className="sokoban-preview-bird" src={sokobanMascot} alt=""/>}
  </div>
}

