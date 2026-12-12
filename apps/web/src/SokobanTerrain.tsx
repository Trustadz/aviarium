import { memo } from 'react'
import type { SokobanContent } from '../../../packages/game-sokoban/src/board.js'

const cellSize = 56
const palette = {
  shadow: 'var(--sk-hedge-shadow)',
  body: 'var(--sk-hedge-body)',
  moss: 'var(--sk-hedge-moss)',
  leaf: 'var(--sk-hedge-leaf)',
  soft: 'var(--sk-hedge-soft)',
  light: 'var(--sk-hedge-light)',
  vein: 'var(--sk-hedge-vein)',
}

const pathDefs = {
  canopy: [
    ['M', -21, 7], ['C', -29, 4, -28, -5, -22, -9], ['C', -23, -15, -17, -20, -12, -19],
    ['C', -10, -25, -2, -27, 4, -23], ['C', 9, -27, 17, -23, 18, -17],
    ['C', 26, -17, 29, -10, 25, -5], ['C', 30, 0, 26, 8, 21, 10],
    ['C', 22, 17, 15, 22, 10, 20], ['C', 6, 26, -2, 26, -6, 22],
    ['C', -12, 24, -19, 20, -19, 15], ['C', -26, 15, -26, 9, -21, 7], ['Z']
  ],
  blade: [
    ['M', 0, 10], ['C', -2, 6, -6, 5, -6, 0], ['Q', -6, -6, -2, -9], ['Q', 1, -12, 4, -14],
    ['Q', 5, -9, 6, -6], ['C', 8, 0, 4, 7, 0, 10], ['Z']
  ],
  narrow: [
    ['M', 0, 9], ['C', -4, 5, -5, 1, -3, -4], ['Q', -1, -9, 5, -13], ['Q', 4, -8, 5, -4],
    ['C', 7, 1, 3, 7, 0, 9], ['Z']
  ],
  vein: [['M', 0, 5], ['Q', .2, -2, 3, -7], ['Q', 1.3, -1.7, .8, 4.6], ['Q', .4, 5.4, 0, 5], ['Z']]
} as const

// Stamp the Penpot leaves into one path per shade. Stems and canopy bridges
// grow only between neighboring wall cells, including interior walls.
function hedgePaths(rows: string[], width: number, height: number) {
  const layers = Array.from({ length: 5 }, () => new Map<string, string[]>())
  const cells = [...rows.join('')]
  const wall = (col: number, row: number) => col >= 0 && col < width && row >= 0 && row < height && rows[row][col] === '#'
  const pickColor = (index: number, first: string, second: string) => index % 3 === 0 ? first : second
  function stamp(layer: number, col: number, row: number, kind: keyof typeof pathDefs, x: number, y: number,
    scaleX: number, scaleY: number, angle: number, color: string) {
    const radians = angle * Math.PI / 180
    const cos = Math.cos(radians)
    const sin = Math.sin(radians)
    const point = (px: number, py: number) => {
      const dx = px * scaleX
      const dy = py * scaleY
      return `${(col * cellSize + x + dx * cos - dy * sin).toFixed(2)} ${(row * cellSize + y + dx * sin + dy * cos).toFixed(2)}`
    }
    const path = pathDefs[kind].map(([cmd, ...values]) => {
      const coords: string[] = []
      for (let i = 0; i < values.length; i += 2) coords.push(point(values[i], values[i + 1]))
      return cmd + coords.join(' ')
    }).join('')
    const item = layers[layer]
    const paths = item.get(color)
    if (paths) paths.push(path)
    else item.set(color, [path])
  }
  cells.forEach((value, i) => {
    if (value !== '#') return
    const col = i % width
    const row = Math.floor(i / width)
    const variation = (i * 17 + row * 11) % 7 - 3
    const east = wall(col + 1, row)
    const south = wall(col, row + 1)
    const west = wall(col - 1, row)
    const north = wall(col, row - 1)
    const mark = (layer: number, kind: keyof typeof pathDefs, x: number, y: number, sx: number, sy: number,
      angle: number, color: string) => stamp(layer, col, row, kind, x, y, sx, sy, angle, color)
    mark(0, 'canopy', 28, 28, .98, 1, variation, palette.shadow)
    if (east) mark(0, 'canopy', 55, 29, .72, .77, -7, palette.shadow)
    if (south) mark(0, 'canopy', 28, 55, .77, .71, 10, palette.shadow)
    if (east && south && wall(col + 1, row + 1)) mark(0, 'canopy', 52, 51, .7, .7, 12, palette.shadow)
    mark(1, 'canopy', 27, 26, .90, .88, variation * 2, palette.body)
    if (east) mark(1, 'canopy', 52, 25, .75, .66, 13, palette.body)
    if (south) mark(1, 'canopy', 27, 51, .69, .78, -8, palette.body)
    mark(2, 'canopy', 23 + variation, 23, .66, .66, -12 + variation, palette.moss)
    mark(2, 'canopy', 35, 35 - variation, .51, .47, 15, palette.moss)
    if (east) mark(2, 'canopy', 49, 23 + variation, .48, .52, 20, palette.moss)
    if (south) mark(2, 'canopy', 27 + variation, 48, .46, .54, -11, palette.moss)
    const sprays: [number, number, number, number, 'blade' | 'narrow', string][] = [
      [23 + variation, 19, 1.04, -37 + variation * 3, 'blade', palette.soft],
      [33 + variation, 22, .95, 17 + variation * 3, 'blade', palette.leaf],
      [18, 31 - variation, .78, -79 + variation * 3, 'narrow', palette.leaf],
      [36, 33 - variation, .8, 56 + variation * 4, 'blade', pickColor(i, palette.soft, palette.leaf)]
    ]
    if (east) sprays.push([48, 22 + variation, .75, 45 + variation * 3, 'narrow', palette.soft])
    if (south) sprays.push([26 + variation, 47, .80, -32 + variation * 4, 'blade', palette.leaf])
    for (const [x, y, size, rotation, kind, color] of sprays) mark(3, kind, x, y, size, size, rotation, color)
    if (i % 3 !== 1) {
    mark(3, 'narrow', 24 + variation, 17, .59, .63, -37 + variation * 3, palette.light)
    if (i % 3 === 0) mark(4, 'vein', 36, 33 - variation, .67, .67, 56 + variation * 4, palette.vein)
    }
    if (!east && col + 1 < width) mark(3, 'blade', 50, 31 + variation * 1.1, .64, .65 + (i % 3) * .06, 72 + variation * 5, palette.body)
    if (!west && col > 0) mark(3, 'blade', 6, 29 + variation * .9, .62, .65 + (i % 2) * .08, -79 + variation * 4, palette.body)
    if (!north && row > 0) mark(3, 'blade', 27 + variation * 1.8, 6, .67, .67 + (i % 3) * .055, -8 + variation * 5, palette.body)
    if (!south && row + 1 < height) mark(3, 'blade', 32 + variation * 1.9, 50, .66, .68 + (i % 2) * .08, 170 + variation * 5, palette.body)
  })
  return layers.flatMap(layer => Array.from(layer, ([fill, paths]) => ({ fill, d: paths.join(' ') })))
}

export const SokobanTerrain = memo(function SokobanTerrain({ content }: { content: SokobanContent }) {
  const { width, height, rows } = content
  const cells = [...rows.join('')]
  const tiles = cells.map((cell, index) => ({
    x: index % width,
    y: Math.floor(index / width),
    index,
    wall: cell === '#',
  }))
  const floor = tiles.filter(tile => !tile.wall)
  const isWall = (x: number, y: number) => rows[y]?.[x] === '#'
  const isInterior = (x: number, y: number) => x > 0 && x < width - 1 && y > 0 && y < height - 1
  const seams = tiles.map(({ x, y, wall }) => {
    const left = x * cellSize
    const top = y * cellSize
    const right = left + cellSize
    const bottom = top + cellSize
    const interior = isInterior(x, y)
    const east = x + 1 < width && ((!wall && !isWall(x + 1, y)) || (interior && isInterior(x + 1, y)))
    const south = y + 1 < height && ((!wall && !isWall(x, y + 1)) || (interior && isInterior(x, y + 1)))
    return (east ? `M${right} ${top}V${bottom}` : '') + (south ? `M${left} ${bottom}H${right}` : '')
  }).join('')
  const rim = 13
  return <svg className="sk-terrain" viewBox={`0 0 ${width * cellSize} ${height * cellSize}`}
    aria-hidden="true" focusable="false">
    <g fill="var(--sokoban-floor-edge)">
      <rect x={cellSize} y={cellSize} width={(width - 2) * cellSize} height={(height - 2) * cellSize}/>
      {floor.map(({ x, y, index }) => {
        const left = isWall(x - 1, y) ? rim : 0
        const right = isWall(x + 1, y) ? rim : 0
        const top = isWall(x, y - 1) ? rim : 0
        const bottom = isWall(x, y + 1) ? rim : 0
        return <rect key={index} x={x * cellSize - left} y={y * cellSize - top}
          width={cellSize + left + right} height={cellSize + top + bottom}/>
      })}
    </g>
    <g fill="var(--sokoban-floor)">
      {floor.map(({ x, y, index }) => <rect key={index} x={x * cellSize} y={y * cellSize}
        width={cellSize} height={cellSize}/>)}
    </g>
    <path className="sk-cell-seams" d={seams} vectorEffect="non-scaling-stroke"/>
    {hedgePaths(rows, width, height).map(({ fill, d }, index) => <path key={index} className="sk-hedge" fill={fill} d={d}/>)}
  </svg>
})
