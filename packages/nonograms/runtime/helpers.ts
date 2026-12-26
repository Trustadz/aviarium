import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import { effectiveChapterRules, packStopAt } from '../../game-sdk/src/packs.js'
import { formatSeedCode, parseSeedCode } from '../../game-sdk/src/seed-code.js'
import {
  createNonogramAttempt, nonogramSaveSchema, nonogramsId, quickNonogram, resumeHintCooldown,
  type NonogramLevel, type NonogramPack, type NonogramRules, type NonogramSave, type QuickDescriptor,
} from '../src/contracts.js'
import { difficultyLabels } from '../src/difficulty/config.js'
import { isColorPuzzle, randomDifficulties, randomSizes } from '../src/puzzles.js'
import { nonogramLevelFacts } from '../src/presentation.js'

export {
  hintCooldownForStage, hintCooldownMs, hintCooldownRemaining, hintCooldownRemainingWhilePaused,
  hintStageCooldownMs, pauseHintCooldown, resetNonogramInput, resumeHintCooldown,
  type HintState, type NonogramLevel, type NonogramPack, type NonogramRules, type NonogramSave,
  type QuickDescriptor,
} from '../src/contracts.js'
export { hintStateFrom, hintStillApplies, restoreHint, type StoredHint } from '../src/hint-state.js'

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

/** Game-owned Nonogram presentation settings; both default to on. */
export function effectivePreferences(init: RuntimeInit): { nonogramHints: boolean; nonogramTimer: boolean } {
  const preference = (key: 'nonogramHints' | 'nonogramTimer') =>
    typeof init.preferences[key] === 'boolean' ? init.preferences[key] as boolean : true
  return { nonogramHints: preference('nonogramHints'), nonogramTimer: preference('nonogramTimer') }
}

/** The pack stop (with its chapter) and effective chapter rules for a level. */
export function packLocationFor(init: RuntimeInit, level: NonogramLevel) {
  const pack = init.pack as NonogramPack | undefined
  if (!pack || !level.pack) return undefined
  const location = packStopAt(pack, level.pack.stop)
  if (!location) return undefined
  return { pack, location, rules: effectiveChapterRules(location.chapter, location.chapterStop) }
}

export function packTitle(init: RuntimeInit, pack: NonogramPack) {
  return pack.builtIn ? translator(init)(pack.data.title) : pack.data.title
}

export function chapterTitle(init: RuntimeInit, pack: NonogramPack, title: string) {
  return pack.builtIn ? translator(init)(title) : title
}

export function levelTitle(init: RuntimeInit, level: NonogramLevel) {
  return level.source === 'Built-in' || level.source === 'Generated'
    ? translator(init)(level.title)
    : level.title
}

export function displayTime(elapsedMs: number) {
  const seconds = Math.floor(elapsedMs / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}

export function shareCode(init: RuntimeInit, level: NonogramLevel): string | undefined {
  if (level.source !== 'Generated' || !level.seed) return undefined
  const preferences = effectivePreferences(init)
  const options = { nonogramHints: preferences.nonogramHints, nonogramTimer: preferences.nonogramTimer }
  try {
    if (level.generatorVersion === 1) {
      const content = level.content
      const size = randomSizes.find(value => value === content.rows.length)
      const difficulty = randomDifficulties.find(value => value === level.difficulty)
      if (!size || !difficulty) return undefined
      return formatSeedCode({
        game: nonogramsId, version: 1, seed: level.seed,
        board: { size, difficulty, variation: isColorPuzzle(content) ? 'color' : 'classic' },
        options,
      })
    }
    if (isColorPuzzle(level.content)) return undefined
    const difficulty = difficultyLabels.find(value => value === level.difficulty)
    if (!difficulty) return undefined
    return formatSeedCode({
      game: nonogramsId, version: 2, seed: level.seed, board: { difficulty }, options,
    })
  } catch {
    return undefined
  }
}

function invalidSeedOptions(): never {
  throw new Error('seed_invalid_options')
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function descriptorFromCode(code: string): QuickDescriptor {
  const parsed = parseSeedCode(code, nonogramsId)
  if (!parsed.ok) throw new Error('seed_' + parsed.error)
  const { version, seed, board } = parsed.value
  if (version === 1) {
    if (Object.keys(board).some(key => key !== 'size' && key !== 'difficulty' && key !== 'variation'))
      return invalidSeedOptions()
    const size = randomSizes.find(value => value === board.size)
    const difficulty = randomDifficulties.find(value => value === board.difficulty)
    let variation: 'classic' | 'color'
    if (board.variation === undefined || board.variation === 'classic') variation = 'classic'
    else if (board.variation === 'color') variation = 'color'
    else return invalidSeedOptions()
    if (!size || !difficulty) return invalidSeedOptions()
    return { seed, size, difficulty, variation, version: 1 }
  }
  if (version === 2) {
    if (Object.keys(board).some(key => key !== 'difficulty')) return invalidSeedOptions()
    const difficulty = difficultyLabels.find(value => value === board.difficulty)
    if (!difficulty) return invalidSeedOptions()
    return { seed, difficulty, version: 2 }
  }
  throw new Error('seed_unsupported-version')
}

/**
 * Turn a seed code or raw platform seed input into a Quick Play descriptor.
 * Version 1 covers frozen Classic and Color boards (size/difficulty/variation);
 * version 2 is the measured tier path and carries only the difficulty label.
 */
export function seedDescriptor(
  init: RuntimeInit, seedInput: NonNullable<RuntimeInit['seedInput']>,
): QuickDescriptor {
  void init
  if (seedInput.code !== undefined && seedInput.code !== '') return descriptorFromCode(seedInput.code)
  if (seedInput.version !== undefined && seedInput.version !== 1 && seedInput.version !== 2)
    throw new Error('seed_unsupported-version')
  const board: unknown = seedInput.board ?? {}
  if (!isRecord(board)) return invalidSeedOptions()
  if (Object.keys(board).some(key => key !== 'variation' && key !== 'difficulty' && key !== 'size'))
    return invalidSeedOptions()
  if (board.variation !== undefined && board.variation !== 'classic' && board.variation !== 'color')
    return invalidSeedOptions()
  const variation = board.variation === 'color' ? 'color' : 'classic'
  const seed = typeof seedInput.seed === 'string' && seedInput.seed.length > 0
    ? seedInput.seed
    : crypto.randomUUID()
  if (variation === 'color') {
    if (seedInput.version === 2) return invalidSeedOptions()
    const size = randomSizes.find(value => value === board.size)
    const difficulty = randomDifficulties.find(value => value === board.difficulty)
    if (!size || !difficulty) return invalidSeedOptions()
    return { seed, size, difficulty, variation: 'color', version: 1 }
  }
  if (seedInput.version === 1) {
    const size = randomSizes.find(value => value === board.size)
    const difficulty = randomDifficulties.find(value => value === board.difficulty)
    if (!size || !difficulty) return invalidSeedOptions()
    return { seed, size, difficulty, variation: 'classic', version: 1 }
  }
  // Classic raw Quick Play/replay: v2 owns its size, so the size field is
  // accepted but ignored; the difficulty defaults to Medium when absent.
  const difficulty = board.difficulty === undefined ? 'Medium'
    : difficultyLabels.find(value => value === board.difficulty)
  if (!difficulty) return invalidSeedOptions()
  return { seed, difficulty, version: 2 }
}

/** Attach level presentation facts locally so offline surfaces match server data. */
export function withLevelFacts(level: NonogramLevel): NonogramLevel {
  if (level.presentation) return level
  const presentation = nonogramLevelFacts(level.content)
  return presentation ? { ...level, presentation } : level
}

function workerLevel(value: unknown): value is NonogramLevel {
  return Boolean(value) && typeof value === 'object' && typeof (value as { id?: unknown }).id === 'string'
}

/**
 * Generate on the main thread. The generator is pure and deterministic, so this
 * is safe as a fallback when a browser blocks a Blob worker from the sandboxed
 * runtime document (restricted Firefox/WebKit settings, extensions, old
 * engines) or the worker cannot start. Normal runs still use the worker.
 */
async function generateWithoutWorker(descriptor: QuickDescriptor, cause?: unknown): Promise<NonogramLevel> {
  let level: NonogramLevel | undefined
  try {
    level = await quickNonogram(descriptor)
  } catch (error) {
    if (cause instanceof Error) throw cause
    throw error
  }
  if (level) return withLevelFacts(level)
  if (cause instanceof Error) throw cause
  throw new Error('generation_failed')
}

/**
 * One generation job in the package's declared Blob worker. Non-worker hosts
 * (for example Node unit tests) and browsers that cannot run the worker use the
 * same deterministic generator directly.
 */
export async function generateWithWorker(init: RuntimeInit, descriptor: QuickDescriptor): Promise<NonogramLevel> {
  if (typeof Worker !== 'function') return generateWithoutWorker(descriptor)
  const source = init.workers['nonogram-quick-play']
  if (!source) return generateWithoutWorker(descriptor)
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  let worker: Worker
  try {
    worker = new Worker(url)
  } catch (error) {
    URL.revokeObjectURL(url)
    return generateWithoutWorker(descriptor, error)
  }
  try {
    return await new Promise<NonogramLevel>((resolve, reject) => {
      // Leave room inside the platform's 20-second preparation guard so a
      // stuck worker can fall back before the host times out.
      const timer = setTimeout(() => reject(new Error('worker_timeout')), 15_000)
      worker.onmessage = (event: MessageEvent<{ id?: unknown; level?: unknown; error?: unknown }>) => {
        clearTimeout(timer)
        if (typeof event.data?.error === 'string') { reject(new Error(event.data.error)); return }
        if (workerLevel(event.data?.level)) resolve(withLevelFacts(event.data.level))
        else reject(new Error('generation_failed'))
      }
      worker.onerror = worker.onmessageerror = () => { clearTimeout(timer); reject(new Error('worker_failed')) }
      worker.postMessage({ id: 'generate', ...descriptor })
    })
  } catch (error) {
    worker.terminate()
    return generateWithoutWorker(descriptor, error)
  } finally {
    worker.terminate()
    URL.revokeObjectURL(url)
  }
}

export async function prepareSeedLevel(init: RuntimeInit): Promise<NonogramLevel> {
  return generateWithWorker(init, seedDescriptor(init, init.seedInput ?? {}))
}

export async function prepareLevel(init: RuntimeInit): Promise<NonogramLevel> {
  if (init.level !== undefined && init.level !== null) return init.level as NonogramLevel
  if (init.mode === 'seed-review') return prepareSeedLevel(init)
  throw new Error('level_missing')
}

export function prepareInitialSave(init: RuntimeInit, level: NonogramLevel): NonogramSave {
  let save: NonogramSave
  if (init.initialState !== undefined) {
    if (isRecord(init.initialState) && typeof init.initialState.game === 'string' &&
        init.initialState.game !== nonogramsId) throw new Error('save_level_mismatch')
    if (isRecord(init.initialState) && typeof init.initialState.ruleset === 'number' &&
        init.initialState.ruleset !== level.ruleset) throw new Error('save_level_mismatch')
    const parsed = nonogramSaveSchema.parse(init.initialState)
    if (parsed.game !== nonogramsId || parsed.level !== level.id || parsed.levelRevision !== level.revision ||
        parsed.ruleset !== level.ruleset) throw new Error('save_level_mismatch')
    save = parsed
  } else {
    save = createNonogramAttempt(level, init.pack as NonogramPack | undefined, init.playOptions)
  }
  if (init.mode === 'gameplay') save = resumeHintCooldown(save, Date.now())
  return save
}

export async function newGameLevel(init: RuntimeInit, level: NonogramLevel): Promise<NonogramLevel> {
  const color = isColorPuzzle(level.content)
  const seed = crypto.randomUUID()
  if (color || level.generatorVersion === 1) {
    const size = randomSizes.find(value => value === level.content.rows.length)
    if (!size) throw new Error('new_game_unavailable')
    const difficulty = randomDifficulties.find(value => value === level.difficulty) ?? 'Medium'
    return generateWithWorker(init, { seed, size, difficulty, variation: color ? 'color' : 'classic', version: 1 })
  }
  const difficulty = difficultyLabels.find(value => value === level.difficulty) ?? 'Medium'
  return generateWithWorker(init, { seed, difficulty, version: 2 })
}
