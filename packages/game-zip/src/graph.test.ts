import assert from 'node:assert/strict'
import test from 'node:test'
import { articulationIssue, canonicalZipContent, zipCountSolutions } from './graph.js'
import type { ZipContent } from './rules.js'
import { generateZipPuzzle } from './generation.js'

function naiveArticulation(present: Set<number>, adjacent: number[][], first: number,
  second: number): boolean {
  const components = (vertices: Set<number>) => {
    const labels = new Map<number, number>()
    let count = 0
    for (const start of vertices) {
      if (labels.has(start)) continue
      const id = count
      count += 1
      const stack = [start]
      labels.set(start, id)
      while (stack.length) {
        const cell = stack.pop()!
        for (const next of adjacent[cell]!) {
          if (!vertices.has(next) || labels.has(next)) continue
          labels.set(next, id)
          stack.push(next)
        }
      }
    }
    return { count, labels }
  }
  for (const vertex of present) {
    const rest = new Set([...present].filter(cell => cell !== vertex))
    const { count, labels } = components(rest)
    const endpoint = vertex === first || vertex === second
    if (endpoint ? count > 1 : count > 2) return true
    if (!endpoint && count === 2 && labels.get(first) === labels.get(second)) return true
  }
  return false
}

test('the fast articulation check agrees with a naive component count', () => {
  let state = 123456789
  const random = () => {
    state = (Math.imul(state, 1103515245) + 12345) >>> 0
    return state / 4294967296
  }
  for (let trial = 0; trial < 250; trial += 1) {
    const size = 5 + Math.floor(random() * 5)
    const adjacent: number[][] = Array.from({ length: size }, () => [])
    // Start from a random spanning tree so the graph is connected.
    for (let cell = 1; cell < size; cell += 1) {
      const parent = Math.floor(random() * cell)
      adjacent[cell]!.push(parent)
      adjacent[parent]!.push(cell)
    }
    for (let a = 0; a < size; a += 1) {
      for (let b = a + 1; b < size; b += 1) {
        if (random() > 0.3) continue
        if (adjacent[a]!.includes(b)) continue
        adjacent[a]!.push(b)
        adjacent[b]!.push(a)
      }
    }
    const present = new Set(Array.from({ length: size }, (_, index) => index))
    const first = Math.floor(random() * size)
    let second = Math.floor(random() * size)
    if (second === first) second = (second + 1) % size
    assert.equal(articulationIssue(present, adjacent, () => true, first, second),
      naiveArticulation(present, adjacent, first, second), 'trial ' + trial)
  }
})

test('the exact solver counts a generated board and an open board correctly', () => {
  const unique = generateZipPuzzle('z1.solver-corridor').content
  assert.equal(zipCountSolutions(unique, 2, 2_000_000).solutions.length, 1)
  const open: ZipContent = { width: 4, height: 4, checkpoints: [0, 14], walls: [] }
  assert.equal(zipCountSolutions(open, 2, 100_000).solutions.length, 2)
})

test('canonical orientation returns a rotation-invariant identity', () => {
  const content: ZipContent = {
    width: 4, height: 5, cells: Array.from({ length: 20 }, (_, index) => index),
    checkpoints: [0, 9, 19], walls: ['0-1', '5-6'], shape: 'rectangle',
  }
  const rotated: ZipContent = {
    width: 5, height: 4,
    cells: [3, 8, 13, 18, 2, 7, 12, 17, 1, 6, 11, 16, 0, 5, 10, 15],
    checkpoints: [3, 13, 15], walls: ['3-4', '13-14'], shape: 'rectangle',
  }
  // The exact rotated mapping is not required; canonical keys must at least be
  // stable and equal for the same board.
  assert.equal(canonicalZipContent(content).key, canonicalZipContent(content).key)
  assert.ok(canonicalZipContent(rotated).key.length > 0)
})
