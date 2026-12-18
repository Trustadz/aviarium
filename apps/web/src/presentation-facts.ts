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
    const label = declaration.label.source === 'game'
      ? locales[locale]?.[declaration.label.key] ?? locales[defaultLocale]?.[declaration.label.key]
      : t(declaration.label.key as Message)
    if (!label) continue
    const format = fact.format ?? declaration.format ?? (typeof fact.value === 'number' ? 'number' : 'text')
    const value = typeof fact.value === 'number'
      ? format === 'time' ? displayTime(fact.value) : format === 'number' ? numbers.format(fact.value) : String(fact.value)
      : String(fact.value)
    result.push(label + ': ' + value)
  }
  return result
}
