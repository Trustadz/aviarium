import { quickZip, type ZipLevel, type ZipSave } from '../../../packages/game-zip/src/contracts.js'
import {
  zipCheckpointAt, zipColumn, zipPlayableCells, zipRow, type ZipContent,
} from '../../../packages/game-zip/src/rules.js'
import zipMascot from './art/game-menu/mascots/zip-mascot.webp'
import './zip.css'

const fallback: ZipContent = quickZip('preview-board').content

function wallLine(wall: string, content: ZipContent) {
  const [left, right] = wall.split('-').map(Number)
  if (left === undefined || right === undefined) return undefined
  if (right === left + 1 && zipRow(left, content.width) === zipRow(right, content.width)) {
    const column = zipColumn(right, content.width)
    const row = zipRow(left, content.width)
    return { x1: column, y1: row, x2: column, y2: row + 1 }
  }
  if (right === left + content.width) {
    const column = zipColumn(left, content.width)
    const row = zipRow(right, content.width)
    return { x1: column, y1: row, x2: column + 1, y2: row }
  }
  return undefined
}

export function ZipPreview({ level, attempt, thumbnail = false }: {
  level?: ZipLevel
  attempt?: ZipSave
  thumbnail?: boolean
}) {
  const content = level?.content ?? fallback
  const path = attempt?.path ?? []
  const checkpoints = zipCheckpointAt(content)
  const cells = zipPlayableCells(content)
  const points = path.map(cell => (zipColumn(cell, content.width) + 0.5) + ',' + (zipRow(cell, content.width) + 0.5)).join(' ')
  return <div className="zip-preview zip-theme" aria-hidden="true">
    <svg viewBox={'0 0 ' + content.width + ' ' + content.height}>
      {cells.map(cell => <rect key={cell} className="zip-preview-cell"
        x={zipColumn(cell, content.width) + 0.035} y={zipRow(cell, content.width) + 0.035}
        width={0.93} height={0.93} rx={0.06}/>)}
      {content.walls.map(wall => {
        const line = wallLine(wall, content)
        return line ? <line key={wall} className="zip-preview-wall" {...line}/> : null
      })}
      {path.length > 1 && <polyline className="zip-preview-line" points={points}/>}
      {[...checkpoints.entries()].map(([cell, number]) => {
        const x = zipColumn(cell, content.width) + 0.5
        const y = zipRow(cell, content.width) + 0.5
        return <g key={cell}>
          <circle className="zip-preview-checkpoint" cx={x} cy={y} r={thumbnail ? 0.2 : 0.34}/>
          {!thumbnail && <text className="zip-preview-number" x={x} y={y} fontSize={0.36}
            textAnchor="middle" dominantBaseline="central">{number}</text>}
        </g>
      })}
    </svg>
    {!thumbnail && <img className="zip-preview-bird" src={zipMascot} alt=""/>}
  </div>
}

let sample: ZipLevel | undefined

export function zipPreviewSample() {
  sample ??= quickZip('preview-board')
  return sample
}
