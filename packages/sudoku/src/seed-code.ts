import type { PublishedLevel } from './contracts.js'
import type { Difficulty } from '../../game-sdk/src/index.js'
import type { QuickPlayDescriptor } from './contracts.js'
import { sha256 } from '../../game-sdk/src/sha256.js'

export async function quickPlayId({ seed, difficulty, version, size }: QuickPlayDescriptor) {
  const input = new TextEncoder().encode(JSON.stringify(size === 6 ? [version, size, difficulty, seed] : [version, difficulty, seed]))
  const hash = await sha256(input)
  const prefix = Array.from(hash.subarray(0, 18), byte => byte.toString(16).padStart(2, '0')).join('')
  return 'quick-' + prefix
}

export function quickPlayLevel(id: string, grid: string, { seed, difficulty, version, size }: QuickPlayDescriptor): PublishedLevel {
  return { id, revision: 1, ruleset: size === 6 ? 3 : 1, title: size === 6 ? 'Mini Sudoku' : 'Classic', grid,
    difficulty, source: 'Generated', seed, generatorVersion: version }
}

const codes = { E: 'Easy', M: 'Medium', H: 'Hard', X: 'Extreme', G: 'Genius' } as const satisfies Record<string, Difficulty>

export function formatSeedCode(seed: string, difficulty: Difficulty, version: number, size?: 6) {
  const code = Object.entries(codes).find(([, value]) => value === difficulty)?.[0]
  return `AV${version}${size === 6 ? "-6" : ""}-${code}-${seed}`
}

export function parseSeedCode(text: string) {
  const mini = /^AV([1-9]\d{0,8})-6-([EM])-([\s\S]{1,100})$/.exec(text.trim())
  if (mini) return { version: Number(mini[1]), size: 6 as const, difficulty: mini[2] === 'E' ? 'Easy' as const : 'Medium' as const, seed: mini[3] }
  const match = /^AV([1-9]\d{0,8})-([EMHXG])-([\s\S]{1,100})$/.exec(text.trim())
  if (!match) return
  return { version: Number(match[1]), difficulty: codes[match[2] as keyof typeof codes], seed: match[3] }
}
