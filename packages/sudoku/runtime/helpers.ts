import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import type { Difficulty, GameLevel } from '../../game-sdk/src/index.js'
import type { PresentationFacts } from '../../game-sdk/src/presentation.js'
import { formatSeedCode, parseSeedCode } from '../../game-sdk/src/seed-code.js'
import { effectiveChapterRules, packStopAt } from '../../game-sdk/src/packs.js'
import {
  defaults, hintCooldownRemaining, hintCooldownRemainingWhilePaused, pauseHintCooldown,
  quickPlayDescriptorSchema, quickPlayOptionsSchema, quickPlayVersion, resumeHintCooldown, saveSchema,
  type Preferences, type PublishedLevel, type QuickPlayDescriptor, type SudokuSave,
} from '../src/contracts.js'
import { createSave } from '../src/save.js'
import { quickPlayId, quickPlayLevel } from '../src/seed-code.js'
import type { PublishedPack } from '../src/packs.js'

const playOptionKeys = ['hints', 'autoNotes', 'autoNoteDeletion', 'mistakes', 'timer'] as const

export function translator(init: RuntimeInit) {
  return (message: string, values?: Record<string, string | number>) => {
    const template = init.platformLabels[message] ?? init.locales[init.locale]?.[message] ??
      init.locales[init.defaultLocale]?.[message] ?? message
    return formatTemplate(template, values, init.locale)
  }
}

/** Format the simple ICU plural forms used by game-owned copy, then placeholders. */
export function formatTemplate(template: string, values: Record<string, string | number> | undefined, locale: string) {
  let result = ''
  let index = 0
  while (index < template.length) {
    const open = template.indexOf('{', index)
    if (open < 0) { result += template.slice(index); break }
    result += template.slice(index, open)
    let depth = 1
    let cursor = open + 1
    while (cursor < template.length && depth > 0) {
      if (template[cursor] === '{') depth++
      else if (template[cursor] === '}') depth--
      cursor++
    }
    if (depth !== 0) { result += template.slice(open); break }
    const inner = template.slice(open + 1, cursor - 1)
    const plural = /^(\w+)\s*,\s*plural\s*,(.*)$/s.exec(inner)
    if (plural && values && typeof values[plural[1]!] === 'number') {
      const count = values[plural[1]!] as number
      const branches = new Map<string, string>()
      for (const match of plural[2]!.matchAll(/(=\d+|zero|one|two|few|many|other)\s*\{([^{}]*)\}/g))
        branches.set(match[1]!, match[2]!)
      const category = new Intl.PluralRules(locale).select(count)
      const branch = branches.get('=' + count) ?? branches.get(category) ?? branches.get('other') ?? ''
      result += branch.replace(/#/g, String(count))
    } else if (values && values[inner] !== undefined) {
      result += String(values[inner])
    } else {
      result += template.slice(open, cursor)
    }
    index = cursor
  }
  return result
}

export function effectivePreferences(init: RuntimeInit): Preferences {
  const result = { ...defaults }
  for (const key of Object.keys(result) as (keyof Preferences)[]) {
    const value = init.preferences[key]
    if (typeof value === 'boolean') result[key] = value
  }
  return result
}

export function packLocationFor(init: RuntimeInit, level: PublishedLevel) {
  const pack = init.pack as PublishedPack | undefined
  const location = pack && level.pack ? packStopAt(pack, level.pack.stop) : undefined
  return location ? {
    pack, location,
    rules: effectiveChapterRules(location.chapter, location.chapterStop),
  } : undefined
}

export function packRulesFor(init: RuntimeInit, level: PublishedLevel) {
  return packLocationFor(init, level)?.rules
}

export function aidsFor(init: RuntimeInit, preferences: Preferences, level: PublishedLevel) {
  const rules = packRulesFor(init, level)
  return {
    hints: Boolean(preferences.hints && rules?.hints !== false),
    autoNotes: Boolean(preferences.autoNotes && rules?.autoNotes !== false),
    mistakes: Boolean(preferences.mistakes),
  }
}

export function displayTime(elapsedMs: number) {
  const seconds = Math.floor(elapsedMs / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function levelTitle(init: RuntimeInit, level: PublishedLevel) {
  const t = translator(init)
  if (level.source === 'Built-in') return t(level.title)
  if (level.id.startsWith('quick-') && level.source === 'Generated')
    return t(level.ruleset === 3 ? 'Mini Sudoku' : 'Quick Play')
  return level.title
}

export function packTitle(init: RuntimeInit, pack: PublishedPack) {
  return pack.builtIn ? translator(init)(pack.data.title) : pack.data.title
}

export function chapterTitle(init: RuntimeInit, pack: PublishedPack, title: string) {
  return pack.builtIn ? translator(init)(title) : title
}

function randomSeed() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)),
    byte => byte.toString(16).padStart(2, '0')).join('')
}

export function shareCode(init: RuntimeInit, level: PublishedLevel) {
  if (level.source !== 'Generated' || !level.seed) return undefined
  const difficulty = level.difficulty as Difficulty
  if (!['Easy', 'Medium', 'Hard', 'Extreme', 'Genius'].includes(difficulty)) return undefined
  const preferences = effectivePreferences(init)
  const options = Object.fromEntries(playOptionKeys.map(key => [key, Boolean(preferences[key])]))
  try {
    return formatSeedCode({
      game: 'sudoku', version: level.generatorVersion ?? quickPlayVersion, seed: level.seed,
      board: { difficulty, ...(level.ruleset === 3 ? { size: 6 } : {}) }, options,
    })
  } catch {
    return undefined
  }
}

export function presentationFacts(save: SudokuSave): PresentationFacts {
  return {
    version: 1,
    facts: typeof save.hintsUsed === 'number'
      ? [{ key: 'hintsUsed', value: save.hintsUsed, format: 'number' }]
      : [],
  }
}

function workerSource(init: RuntimeInit) {
  const source = init.workers['sudoku-quick-play']
  if (!source) throw new Error('worker_missing')
  return source
}

/** One generation job in the package's declared Blob worker. */
export async function generateWithWorker(init: RuntimeInit, descriptor: QuickPlayDescriptor): Promise<string> {
  const url = URL.createObjectURL(new Blob([workerSource(init)], { type: 'text/javascript' }))
  const worker = new Worker(url)
  try {
    return await new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('worker_timeout')), 30_000)
      worker.onmessage = (event: MessageEvent<{ id?: unknown; grid?: unknown; error?: unknown }>) => {
        clearTimeout(timer)
        if (typeof event.data?.error === 'string') { reject(new Error(event.data.error)); return }
        if (typeof event.data?.grid === 'string') resolve(event.data.grid)
        else reject(new Error('worker_failed'))
      }
      worker.onerror = worker.onmessageerror = () => { clearTimeout(timer); reject(new Error('worker_failed')) }
      worker.postMessage({ id: 'generate', ...descriptor })
    })
  } finally {
    worker.terminate()
    URL.revokeObjectURL(url)
  }
}

export function seedDescriptor(init: RuntimeInit, seedInput: NonNullable<RuntimeInit['seedInput']>) {
  const parsed = parseSeedCode(seedInput.code ?? '', 'sudoku')
  if (seedInput.code && !parsed.ok) throw new Error('seed_' + parsed.error)
  const version = seedInput.code && parsed.ok ? parsed.value.version : seedInput.version ?? quickPlayVersion
  if (version !== quickPlayVersion) throw new Error('seed_unsupported-version')
  const seed = seedInput.code && parsed.ok ? parsed.value.seed : seedInput.seed ?? randomSeed()
  const rawBoard = seedInput.board ?? (seedInput.code && parsed.ok ? parsed.value.board : undefined) ?? {}
  if (Object.keys(rawBoard).some(key => key !== 'difficulty' && key !== 'size')) throw new Error('seed_invalid_options')
  const board = quickPlayOptionsSchema.safeParse({ difficulty: 'Medium', ...rawBoard })
  if (!board.success) throw new Error('seed_invalid_options')
  const descriptor = quickPlayDescriptorSchema.safeParse({ ...board.data, seed, version })
  if (!descriptor.success) throw new Error('seed_invalid_options')
  return descriptor.data
}

export async function prepareSeedLevel(init: RuntimeInit): Promise<PublishedLevel> {
  const descriptor = seedDescriptor(init, init.seedInput ?? {})
  const grid = await generateWithWorker(init, descriptor)
  return quickPlayLevel(await quickPlayId(descriptor), grid, descriptor)
}

export async function prepareLevel(init: RuntimeInit): Promise<PublishedLevel> {
  if (init.level !== undefined && init.level !== null) return init.level as PublishedLevel
  if (init.mode === 'seed-review') return prepareSeedLevel(init)
  throw new Error('level_missing')
}

export function prepareInitialSave(init: RuntimeInit, level: PublishedLevel) {
  const preferences = effectivePreferences(init)
  let save: SudokuSave
  if (init.initialState !== undefined) {
    const parsed = saveSchema.parse(init.initialState)
    if (parsed.game !== 'sudoku' || parsed.level !== level.id || parsed.levelRevision !== level.revision ||
        parsed.ruleset !== level.ruleset) throw new Error('save_level_mismatch')
    save = parsed
  } else {
    save = createSave(level, init.pack as PublishedPack | undefined,
      init.playOptions as Parameters<typeof createSave>[2])
  }
  if (init.mode === 'gameplay') save = resumeHintCooldown(save, Date.now())
  if (init.mode === 'gameplay' || init.mode === 'review')
    save = { ...save, aids: aidsFor(init, preferences, level) }
  const ended = save.completed || save.lives === 0
  return { ...save, ended, resumable: !ended }
}

export async function newGameLevel(init: RuntimeInit, level: PublishedLevel) {
  const difficulty = level.difficulty as Difficulty
  const descriptor = quickPlayDescriptorSchema.safeParse({
    ...(level.ruleset === 3 ? { size: 6 } : {}),
    difficulty: difficulty === 'Easy' || difficulty === 'Medium' || difficulty === 'Hard' ||
      difficulty === 'Extreme' || difficulty === 'Genius' ? difficulty : 'Medium',
    seed: randomSeed(), version: quickPlayVersion,
  })
  if (!descriptor.success) throw new Error('new_game_unavailable')
  const grid = await generateWithWorker(init, descriptor.data)
  return quickPlayLevel(await quickPlayId(descriptor.data), grid, descriptor.data)
}

export {
  hintCooldownRemaining, hintCooldownRemainingWhilePaused, pauseHintCooldown, resumeHintCooldown,
  type SudokuSave,
}
