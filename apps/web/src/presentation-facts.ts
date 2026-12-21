import type {
  CartridgeLocaleResources, PresentationFactDeclaration,
} from '../../../packages/cartridge-sdk/src/manifest.js'
import type { PresentationFacts } from '../../../packages/game-sdk/src/presentation.js'
import type { Translate } from './i18n.js'
import type { Message } from './messages.js'
import { displayTime } from './format-time.js'

/**
 * Resolve data-only facts to platform text using the game's declared labels
 * and locale resources. Unknown keys are skipped rather than shown raw.
 */
function factText(
  fact: PresentationFacts['facts'][number],
  declaration: PresentationFactDeclaration,
  locales: CartridgeLocaleResources,
  locale: string,
  defaultLocale: string,
  numbers: Intl.NumberFormat,
  t: Translate,
): string | undefined {
  const label = declaration.label.source === 'game'
    ? locales[locale]?.[declaration.label.key] ?? locales[defaultLocale]?.[declaration.label.key]
    : t(declaration.label.key as Message)
  if (!label) return undefined
  const format = fact.format ?? declaration.format ?? (typeof fact.value === 'number' ? 'number' : 'text')
  const value = typeof fact.value === 'number'
    ? format === 'time' ? displayTime(fact.value) : format === 'number' ? numbers.format(fact.value) : String(fact.value)
    : String(fact.value)
  return label + ': ' + value
}

export function presentationFactTexts(
  facts: PresentationFacts | null | undefined,
  declarations: readonly PresentationFactDeclaration[] | undefined,
  locales: CartridgeLocaleResources,
  locale: string,
  defaultLocale: string,
  t: Translate,
): string[] {
  if (!facts?.facts.length || !declarations?.length) return []
  const byKey = new Map(declarations.map(declaration => [declaration.key, declaration]))
  const numbers = new Intl.NumberFormat(locale)
  const result: string[] = []
  for (const fact of facts.facts) {
    const declaration = byKey.get(fact.key)
    if (!declaration) continue
    const text = factText(fact, declaration, locales, locale, defaultLocale, numbers, t)
    if (text) result.push(text)
  }
  return result
}

/**
 * Merge several facts payloads (for example a leaderboard attempt and its
 * level) and render them in the manifest declaration order. The first payload
 * wins when both supply the same key.
 */
export function presentationFactTextsFrom(
  payloads: readonly (PresentationFacts | null | undefined)[],
  declarations: readonly PresentationFactDeclaration[] | undefined,
  locales: CartridgeLocaleResources,
  locale: string,
  defaultLocale: string,
  t: Translate,
): string[] {
  if (!declarations?.length) return []
  const facts = new Map<string, PresentationFacts['facts'][number]>()
  for (const payload of payloads) {
    for (const fact of payload?.facts ?? []) if (!facts.has(fact.key)) facts.set(fact.key, fact)
  }
  const numbers = new Intl.NumberFormat(locale)
  const result: string[] = []
  for (const declaration of declarations) {
    const fact = facts.get(declaration.key)
    if (!fact) continue
    const text = factText(fact, declaration, locales, locale, defaultLocale, numbers, t)
    if (text) result.push(text)
  }
  return result
}
