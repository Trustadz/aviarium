import type { RuntimeInit } from '../../cartridge-runtime/src/index.js'
import type { PresentationFacts } from '../../game-sdk/src/presentation.js'
import { formatSeedCode, parseSeedCode } from '../../game-sdk/src/seed-code.js'
import {
  createZipAttempt, resumeZipHintCooldown, zipGeneratorVersion, zipId, zipLevelFromContent, zipSaveSchema,
  type ZipLevel, type ZipSave,
} from '../src/contracts.js'
import { assessZipContent } from '../src/difficulty.js'
import { generateZipPuzzle, zipCuratedContent, zipCuratedSeeds } from '../src/generation.js'
import { parseZipContent, zipTiers, type ZipContent, type ZipTier } from '../src/rules.js'

export type RuntimeTranslate = (message: string, values?: Record<string, string | number>) => string

export function translator(init: RuntimeInit): RuntimeTranslate {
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

/** Game-owned Zip presentation settings; both default to on. */
export function effectivePreferences(init: RuntimeInit): { zipHints: boolean; zipTimer: boolean } {
  const preference = (key: 'zipHints' | 'zipTimer') =>
    typeof init.preferences[key] === 'boolean' ? init.preferences[key] as boolean : true
  return { zipHints: preference('zipHints'), zipTimer: preference('zipTimer') }
}

const lastCurated = new Map<ZipTier, string>()

/**
 * Instant cold/offline Quick Play fallback: an approved bundled board of the
 * requested tier. The server pool is preferred by the platform whenever it can
 * supply a seed; a curated board never needs generation or grading on a device.
 */
export function curatedZipLevel(tier: ZipTier, version = zipGeneratorVersion,
  avoidSeed?: string): ZipLevel | undefined {
  const seeds = zipCuratedSeeds[tier]
  if (!seeds.length) return undefined
  const previous = lastCurated.get(tier)
  const avoid = new Set([previous, avoidSeed].filter((value): value is string => value !== undefined))
  const choices = seeds.length > 1 ? seeds.filter(seed => !avoid.has(seed)) : seeds
  const pool = choices.length ? choices : seeds.filter(seed => seed !== avoidSeed)
  const candidates = pool.length ? pool : seeds
  const seed = candidates[Math.floor(Math.random() * candidates.length)] ?? seeds[0]!
  const content = zipCuratedContent[seed]
  if (!content) return undefined
  lastCurated.set(tier, seed)
  return zipLevelFromContent(seed, content, tier, version)
}

/** The user-facing share code for a current generated or challenge board. */
export function zipShareCode(init: RuntimeInit, level: ZipLevel): string | undefined {
  if (level.source !== 'Generated' && level.source !== 'Challenge') return undefined
  if (!level.seed) return undefined
  if (level.generatorVersion && level.generatorVersion !== zipGeneratorVersion) return undefined
  try {
    return formatSeedCode({
      game: zipId, version: level.generatorVersion ?? zipGeneratorVersion, seed: level.seed,
      board: {}, options: effectivePreferences(init),
    })
  } catch {
    return undefined
  }
}

/** Hints used are shown only when the player used at least one, matching the old tag. */
export function presentationFacts(save: ZipSave): PresentationFacts {
  const hints = typeof save.hints === 'number' ? save.hints : 0
  return {
    version: 1,
    facts: hints > 0 ? [{ key: 'hintsUsed', value: hints, format: 'number' }] : [],
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export interface ZipSeedRequest {
  /** Present for a shared seed code or a platform-selected seed; absent for a fresh board. */
  seed?: string
  tier: ZipTier
  version: number
  /** Shared codes need their measured tier; pool/Quick Play seeds already carry one. */
  assessTier: boolean
}

function invalidSeedOptions(): never {
  throw new Error('seed_invalid_options')
}

export function seedRequest(init: RuntimeInit, input: NonNullable<RuntimeInit['seedInput']>): ZipSeedRequest {
  void init
  if (input.code !== undefined && input.code !== '') {
    const parsed = parseSeedCode(input.code, zipId)
    if (!parsed.ok) throw new Error('seed_' + parsed.error)
    if (parsed.value.version !== zipGeneratorVersion) throw new Error('seed_unsupported-version')
    if (Object.keys(parsed.value.board).length) return invalidSeedOptions()
    return { seed: parsed.value.seed, tier: 'Medium', version: parsed.value.version, assessTier: true }
  }
  if (input.version !== undefined && input.version !== zipGeneratorVersion) throw new Error('seed_unsupported-version')
  const board: unknown = input.board ?? {}
  if (!isRecord(board)) return invalidSeedOptions()
  if (Object.keys(board).some(key => key !== 'difficulty')) return invalidSeedOptions()
  const difficulty = board.difficulty
  const tier = difficulty === undefined ? 'Medium'
    : zipTiers.find(value => value === difficulty)
  if (!tier) return invalidSeedOptions()
  const seed = typeof input.seed === 'string' && input.seed.length > 0 ? input.seed : undefined
  return { ...(seed ? { seed } : {}), tier, version: zipGeneratorVersion, assessTier: false }
}

interface Generated {
  content: ZipContent
  tier?: ZipTier
}

function directGenerate(request: ZipSeedRequest): Generated {
  const puzzle = generateZipPuzzle(request.seed!, request.version)
  const content = parseZipContent(puzzle.content)
  return { content, ...(request.assessTier ? { tier: assessZipContent(content).tier } : {}) }
}

function workerGenerated(value: unknown): value is Generated {
  return isRecord(value) && isRecord(value.content) && (value.tier === undefined || typeof value.tier === 'string')
}

/**
 * Generate in the package's declared Blob worker. Non-worker hosts and browsers
 * that block the worker fall back to the same deterministic generator directly.
 */
export async function generateWithWorker(init: RuntimeInit, request: ZipSeedRequest): Promise<Generated> {
  if (typeof Worker !== 'function') return directGenerate(request)
  const source = init.workers['zip-quick-play']
  if (!source) return directGenerate(request)
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }))
  let worker: Worker
  try {
    worker = new Worker(url)
  } catch {
    URL.revokeObjectURL(url)
    return directGenerate(request)
  }
  try {
    return await new Promise<Generated>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('worker_timeout')), 15_000)
      worker.onmessage = (event: MessageEvent<{ id?: unknown; content?: unknown; tier?: unknown; error?: unknown }>) => {
        clearTimeout(timer)
        if (typeof event.data?.error === 'string') { reject(new Error(event.data.error)); return }
        const generated = { content: event.data?.content, tier: event.data?.tier }
        if (!workerGenerated(generated)) { reject(new Error('generation_failed')); return }
        try {
          resolve({ content: parseZipContent(generated.content), ...(generated.tier ? { tier: generated.tier } : {}) })
        } catch (error) {
          reject(error instanceof Error ? error : new Error('generation_failed'))
        }
      }
      worker.onerror = worker.onmessageerror = () => { clearTimeout(timer); reject(new Error('worker_failed')) }
      worker.postMessage({
        id: 'generate', seed: request.seed, version: request.version, rate: request.assessTier,
      })
    })
  } catch {
    worker.terminate()
    return directGenerate(request)
  } finally {
    worker.terminate()
    URL.revokeObjectURL(url)
  }
}

export async function prepareSeedLevel(init: RuntimeInit): Promise<ZipLevel> {
  const request = seedRequest(init, init.seedInput ?? {})
  if (!request.seed) {
    const curated = curatedZipLevel(request.tier, request.version)
    if (!curated) throw new Error('generation_failed')
    return curated
  }
  const generated = await generateWithWorker(init, request)
  const tier = generated.tier ?? request.tier
  return zipLevelFromContent(request.seed, parseZipContent(generated.content), tier, request.version)
}

export async function prepareLevel(init: RuntimeInit): Promise<ZipLevel> {
  if (init.level !== undefined && init.level !== null) return init.level as ZipLevel
  if (init.mode === 'seed-review') return prepareSeedLevel(init)
  throw new Error('level_missing')
}

export function prepareInitialSave(init: RuntimeInit, level: ZipLevel): ZipSave {
  const content = parseZipContent(level.content)
  let save: ZipSave
  if (init.initialState === undefined) {
    save = createZipAttempt(level, init.playOptions)
  } else {
    if (isRecord(init.initialState) && typeof init.initialState.game === 'string' &&
        init.initialState.game !== zipId) throw new Error('save_level_mismatch')
    if (isRecord(init.initialState) && typeof init.initialState.ruleset === 'number' &&
        init.initialState.ruleset !== level.ruleset) throw new Error('save_level_mismatch')
    const parsed = zipSaveSchema.parse(init.initialState)
    if (parsed.game !== zipId || parsed.level !== level.id || parsed.levelRevision !== level.revision ||
        parsed.ruleset !== level.ruleset) throw new Error('save_level_mismatch')
    save = parsed.path.length ? parsed : { ...parsed, path: [content.checkpoints[0]!] }
  }
  if (init.mode === 'gameplay') save = resumeZipHintCooldown(save, Date.now())
  return save
}

/** A fresh Quick Play-style board for the same measured tier. */
export function newGameLevel(_init: RuntimeInit, level: ZipLevel): ZipLevel {
  const tier = zipTiers.includes(level.difficulty as ZipTier) ? level.difficulty as ZipTier : 'Medium'
  const next = curatedZipLevel(tier, zipGeneratorVersion, level.seed ?? undefined)
  if (!next) throw new Error('new_game_unavailable')
  return next
}

export function displayTime(elapsedMs: number) {
  const seconds = Math.floor(elapsedMs / 1000)
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`
}
