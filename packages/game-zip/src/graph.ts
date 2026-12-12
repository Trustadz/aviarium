import type { ZipContent } from './rules.js'
import { zipEdgeKey, zipNeighbors, zipPlayableCells, zipPlayableSet } from './rules.js'

/**
 * Canonical, solver-facing view of a Zip board. Cells keep their original
 * indices so the graded board and the stored content stay comparable, but every
 * traversal is ordered explicitly so results never depend on Map iteration or
 * input ordering.
 */
export interface ZipEdge {
  a: number
  b: number
  key: string
}

export interface ZipGraph {
  width: number
  height: number
  cells: number[]
  cellSet: Set<number>
  checkpoints: number[]
  checkpointNumber: Map<number, number>
  edges: ZipEdge[]
  /** Edge key -> edge id. */
  edgeId: Map<string, number>
  /** Cell index -> incident edge ids. */
  incident: number[][]
  /** Cell index -> adjacent playable cells that are not walled off. */
  adjacent: number[][]
  walls: Set<string>
  start: number
  end: number
}

export function buildZipGraph(content: ZipContent): ZipGraph {
  const width = content.width
  const height = content.height
  const cells = zipPlayableCells(content)
  const cellSet = zipPlayableSet(content)
  const walls = new Set(content.walls)
  const size = width * height
  const incident: number[][] = Array.from({ length: size }, () => [])
  const adjacent: number[][] = Array.from({ length: size }, () => [])
  const edges: ZipEdge[] = []
  const edgeId = new Map<string, number>()
  for (const cell of cells) {
    for (const next of zipNeighbors(cell, width, height, cellSet)) {
      if (next < cell) continue
      if (walls.has(zipEdgeKey(cell, next))) continue
      const id = edges.length
      edges.push({ a: cell, b: next, key: zipEdgeKey(cell, next) })
      edgeId.set(zipEdgeKey(cell, next), id)
      incident[cell]!.push(id)
      incident[next]!.push(id)
      adjacent[cell]!.push(next)
      adjacent[next]!.push(cell)
    }
  }
  for (const cell of cells) {
    adjacent[cell]!.sort((left, right) => left - right)
    incident[cell]!.sort((left, right) => edges[left]!.a - edges[right]!.a ||
      edges[left]!.b - edges[right]!.b)
  }
  return {
    width, height, cells, cellSet,
    checkpoints: [...content.checkpoints],
    checkpointNumber: new Map(content.checkpoints.map((cell, index) => [cell, index + 1])),
    edges, edgeId, incident, adjacent, walls,
    start: content.checkpoints[0]!,
    end: content.checkpoints[content.checkpoints.length - 1]!,
  }
}

// ---------------------------------------------------------------------------
// Canonical orientation
// ---------------------------------------------------------------------------

function transform(column: number, row: number, width: number, height: number,
  mirrored: boolean, turns: number) {
  let x = column
  let y = row
  let w = width
  let h = height
  if (mirrored) x = w - 1 - x
  for (let turn = 0; turn < turns; turn += 1) {
    const previousX = x
    x = h - 1 - y
    y = previousX
    const swap = w
    w = h
    h = swap
  }
  return { x, y, width: w, height: h }
}

export interface ZipCanonical {
  content: ZipContent
  key: string
}

/**
 * Pick one representative of a board under rotation and reflection. Grading a
 * canonical board makes the confirmed rating independent of how the same
 * puzzle happens to be stored.
 */
export function canonicalZipContent(content: ZipContent): ZipCanonical {
  const width = content.width
  const height = content.height
  let best: ZipCanonical | undefined
  for (const mirrored of [false, true]) {
    for (let turns = 0; turns < 4; turns += 1) {
      const mappings = new Map<number, number>()
      let nextWidth = width
      let nextHeight = height
      for (const cell of zipPlayableCells(content)) {
        const at = transform(cell % width, Math.floor(cell / width), width, height, mirrored, turns)
        nextWidth = at.width
        nextHeight = at.height
        mappings.set(cell, at.y * at.width + at.x)
      }
      const cells = [...mappings.values()].sort((left, right) => left - right)
      const checkpoints = content.checkpoints.map(cell => mappings.get(cell)!)
      const walls = content.walls.map(wall => {
        const [left, right] = wall.split('-').map(Number) as [number, number]
        return zipEdgeKey(mappings.get(left)!, mappings.get(right)!)
      }).sort(compareWall)
      const candidate: ZipContent = {
        width: nextWidth,
        height: nextHeight,
        cells,
        checkpoints,
        walls,
        ...(content.shape ? { shape: content.shape } : {}),
      }
      const key = [nextWidth + 'x' + nextHeight, cells.join(','), checkpoints.join(','),
        walls.join(',')].join('|')
      if (!best || key < best.key) best = { content: candidate, key }
    }
  }
  return best!
}

function compareWall(left: string, right: string) {
  const [a1 = 0, b1 = 0] = left.split('-').map(Number)
  const [a2 = 0, b2 = 0] = right.split('-').map(Number)
  return a1 - a2 || b1 - b2
}

/** Stable identity of a puzzle shape regardless of rotation or reflection. */
export function zipContentKey(content: ZipContent) {
  return canonicalZipContent(content).key
}

// ---------------------------------------------------------------------------
// Exact solver
// ---------------------------------------------------------------------------

export interface ZipSolveResult {
  solutions: number[][]
  /** The whole search space was explored (no limit stop, no budget stop). */
  complete: boolean
  nodes: number
  budgetExhausted: boolean
}

/**
 * Exact solution enumeration, used for the mandatory uniqueness rule. It only
 * prunes states that cannot belong to a complete path, so an exhausted search
 * is a proof. It stops as soon as `limit` solutions are found.
 */
export function zipCountSolutions(content: ZipContent, limit = 2, budget = 1_500_000,
  deadline?: number): ZipSolveResult {
  const graph = buildZipGraph(content)
  const size = graph.width * graph.height
  const visited = new Uint8Array(size)
  const path: number[] = [graph.start]
  visited[graph.start] = 1
  const solutions: number[][] = []
  let nodes = 0
  let budgetExhausted = false
  let stop = false
  const target = graph.checkpoints.length
  const reach = new Int32Array(size)
  let stamp = 0

  function nextReachable(from: number, expected: number) {
    const target = graph.checkpoints[expected - 1]
    if (target === undefined) return true
    if (from === target) return true
    stamp += 1
    reach[from] = stamp
    const queue = [from]
    for (let head = 0; head < queue.length; head += 1) {
      for (const next of graph.adjacent[queue[head]!]!) {
        if (reach[next] === stamp || visited[next]) continue
        const number = graph.checkpointNumber.get(next)
        if (number !== undefined && number > expected) continue
        if (next === target) return true
        reach[next] = stamp
        queue.push(next)
      }
    }
    return false
  }

  function search(current: number, expected: number) {
    nodes += 1
    if (nodes > budget) { budgetExhausted = true; stop = true; return }
    if (deadline !== undefined && nodes % 2048 === 0 && Date.now() > deadline) {
      budgetExhausted = true
      stop = true
      return
    }
    if (path.length === graph.cells.length) {
      if (current === graph.end && expected === target + 1) {
        solutions.push([...path])
        if (solutions.length >= limit) stop = true
      }
      return
    }
    if (current === graph.end) return
    for (const next of graph.adjacent[current]!) {
      if (visited[next]) continue
      const checkpoint = graph.checkpointNumber.get(next)
      if (checkpoint !== undefined) {
        if (checkpoint !== expected) continue
        if (checkpoint === target && path.length + 1 < graph.cells.length) continue
      }
      visited[next] = 1
      path.push(next)
      let dead = false
      // Every unvisited neighbour of the cell we just left must still be able
      // to reach its required degree through unvisited cells and the new head.
      for (const lost of graph.adjacent[current]!) {
        if (lost === next || visited[lost]) continue
        let degree = 0
        for (const option of graph.adjacent[lost]!)
          if (option === next || !visited[option]) degree += 1
        if (lost === graph.end ? degree < 1 : degree < 2) { dead = true; break }
      }
      if (!dead) {
        let total = 1
        for (const cell of graph.cells) if (!visited[cell]) total += 1
        let seen = 1
        const queue = [next]
        for (let head = 0; head < queue.length; head += 1) {
          for (const option of graph.adjacent[queue[head]!]!) {
            if (visited[option]) continue
            visited[option] = 2
            seen += 1
            queue.push(option)
          }
        }
        for (const cell of graph.cells) if (visited[cell] === 2) visited[cell] = 0
        if (seen !== total) dead = true
      }
      if (!dead && expected <= target) {
        // The next required checkpoint must still be reachable without passing
        // through a later checkpoint.
        if (!nextReachable(next, expected)) dead = true
      }
      if (!dead) search(next, checkpoint === undefined ? expected : expected + 1)
      visited[next] = 0
      path.pop()
      if (stop) return
    }
  }

  search(graph.start, 2)
  return {
    solutions,
    complete: !budgetExhausted && solutions.length < limit,
    nodes,
    budgetExhausted,
  }
}

// ---------------------------------------------------------------------------
// Standardized search space (metric X)
// ---------------------------------------------------------------------------

export interface ZipSearchSpace {
  states: number
  complete: boolean
  saturated: boolean
}

interface SearchState {
  head: number
  visited: bigint
  count: number
  next: number
}

/**
 * Forward exploration of every distinct residual state that survives the
 * standardized pruning. The known solution and human deductions are never
 * consulted here.
 */
export function zipSearchSpace(content: ZipContent, budget: number, saturation: number,
  deadline?: number): ZipSearchSpace {
  const graph = buildZipGraph(content)
  const cellIndex = new Map(graph.cells.map((cell, index) => [cell, index]))
  const total = graph.cells.length
  const seen = new Set<string>()
  const stack: SearchState[] = []
  const startBit = 1n << BigInt(cellIndex.get(graph.start)!)
  const keyOf = (head: number, visited: bigint, next: number) =>
    cellIndex.get(head)! + ':' + visited.toString(36) + ':' + next
  stack.push({ head: graph.start, visited: startBit, count: 1, next: 2 })
  seen.add(keyOf(graph.start, startBit, 2))
  let states = 0
  let saturated = false

  function residualOk(head: number, visited: bigint, next: number) {
    const unvisited = new Set<number>()
    for (const cell of graph.cells) if (!(visited & (1n << BigInt(cellIndex.get(cell)!)))) unvisited.add(cell)
    if (unvisited.size === 0) return head === graph.end
    if (head === graph.end) return false
    let headPossible = 0
    for (const neighbor of graph.adjacent[head]!) if (unvisited.has(neighbor)) headPossible += 1
    if (headPossible === 0) return false
    for (const cell of unvisited) {
      let possible = 0
      for (const neighbor of graph.adjacent[cell]!)
        if (unvisited.has(neighbor) || neighbor === head) possible += 1
      if (cell === graph.end ? possible < 1 : possible < 2) return false
    }
    const reached = new Set([head])
    const queue = [head]
    for (let index = 0; index < queue.length; index += 1) {
      for (const neighbor of graph.adjacent[queue[index]!]!) {
        if (!unvisited.has(neighbor) || reached.has(neighbor)) continue
        reached.add(neighbor)
        queue.push(neighbor)
      }
    }
    if (reached.size !== unvisited.size + 1) return false
    if (next <= graph.checkpoints.length) {
      const target = graph.checkpoints[next - 1]!
      const blocked = (cell: number) => {
        const number = graph.checkpointNumber.get(cell)
        return number !== undefined && number > next
      }
      const labels = new Set<number>([head])
      const search = [head]
      let found = false
      for (let index = 0; index < search.length && !found; index += 1) {
        for (const neighbor of graph.adjacent[search[index]!]!) {
          if (!unvisited.has(neighbor) || labels.has(neighbor) || blocked(neighbor)) continue
          if (neighbor === target) { found = true; break }
          labels.add(neighbor)
          search.push(neighbor)
        }
      }
      if (!found) return false
    }
    return !articulationIssue(new Set([...unvisited, head]), graph.adjacent, () => true, head, graph.end)
  }

  while (stack.length) {
    if (deadline !== undefined && states % 256 === 0 && Date.now() > deadline)
      return { states, complete: false, saturated }
    if (states >= saturation) return { states, complete: false, saturated: true }
    if (states >= budget) return { states, complete: false, saturated }
    const state = stack.pop()!
    states += 1
    if (state.count === total) continue
    for (const nextCell of graph.adjacent[state.head]!) {
      if (state.visited & (1n << BigInt(cellIndex.get(nextCell)!))) continue
      const checkpoint = graph.checkpointNumber.get(nextCell)
      if (checkpoint !== undefined) {
        if (checkpoint !== state.next) continue
        if (checkpoint === graph.checkpoints.length && state.count + 1 < total) continue
      }
      const visited = state.visited | (1n << BigInt(cellIndex.get(nextCell)!))
      const next = checkpoint === state.next ? state.next + 1 : state.next
      const key = keyOf(nextCell, visited, next)
      if (seen.has(key)) continue
      if (!residualOk(nextCell, visited, next)) continue
      seen.add(key)
      stack.push({ head: nextCell, visited, count: state.count + 1, next })
    }
  }
  return { states, complete: true, saturated }
}

/**
 * R4: removing an internal cell may not split the remaining path into more than
 * two pieces, and when exactly two pieces appear the path endpoints must fall
 * in different pieces. Only necessary conditions are checked.
 */
export function articulationIssue(
  present: Set<number>,
  adjacent: number[][],
  allowed: (a: number, b: number) => boolean,
  firstEndpoint: number,
  secondEndpoint: number,
): boolean {
  const disc = new Map<number, number>()
  const low = new Map<number, number>()
  const parent = new Map<number, number>()
  const tin = new Map<number, number>()
  const tout = new Map<number, number>()
  const separating = new Map<number, number[]>()
  let clock = 0
  for (const root of present) {
    if (disc.has(root)) continue
    disc.set(root, clock)
    low.set(root, clock)
    tin.set(root, clock)
    clock += 1
    const stack: { vertex: number; index: number; parent: number | undefined }[] =
      [{ vertex: root, index: 0, parent: undefined }]
    while (stack.length) {
      const frame = stack[stack.length - 1]!
      const neighbors = adjacent[frame.vertex]!.filter(next => present.has(next) && allowed(frame.vertex, next))
      if (frame.index < neighbors.length) {
        const next = neighbors[frame.index]!
        frame.index += 1
        if (next === frame.parent) continue
        if (!disc.has(next)) {
          disc.set(next, clock)
          low.set(next, clock)
          tin.set(next, clock)
          clock += 1
          parent.set(next, frame.vertex)
          stack.push({ vertex: next, index: 0, parent: frame.vertex })
        } else {
          low.set(frame.vertex, Math.min(low.get(frame.vertex)!, disc.get(next)!))
        }
      } else {
        stack.pop()
        tout.set(frame.vertex, clock)
        const above = frame.parent
        if (above !== undefined) {
          low.set(above, Math.min(low.get(above)!, low.get(frame.vertex)!))
          if (low.get(frame.vertex)! >= disc.get(above)!) {
            const list = separating.get(above) ?? []
            list.push(frame.vertex)
            separating.set(above, list)
          }
        }
      }
    }
  }
  const subtree = (root: number, cell: number) => {
    const from = tin.get(root)
    const to = tout.get(root)
    const at = tin.get(cell)
    return from !== undefined && to !== undefined && at !== undefined && from <= at && at < to
  }
  for (const vertex of present) {
    const root = !parent.has(vertex)
    const children = separating.get(vertex) ?? []
    const parts = root ? children.length : 1 + children.length
    const endpoint = vertex === firstEndpoint || vertex === secondEndpoint
    if (endpoint) {
      if (parts > 1) return true
      continue
    }
    if (parts > 2) return true
    if (parts !== 2) continue
    if (root) {
      const [a, b] = children as [number, number]
      const firstInA = subtree(a, firstEndpoint)
      const secondInA = subtree(a, secondEndpoint)
      const firstInB = subtree(b, firstEndpoint)
      const secondInB = subtree(b, secondEndpoint)
      if (!((firstInA && secondInB) || (firstInB && secondInA))) return true
    } else {
      const child = children[0]
      if (child === undefined) return true
      if (subtree(child, firstEndpoint) === subtree(child, secondEndpoint)) return true
    }
  }
  return false
}

/** Cache key for a canonical board and a grading configuration. */
export function zipCacheKey(key: string, version: number) {
  return version + '|' + key
}
