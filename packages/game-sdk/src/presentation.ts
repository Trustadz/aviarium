import { z } from 'zod'

/**
 * A small, platform-owned, versioned presentation-fact contract.
 *
 * Values are language-independent tokens or numbers. They are not authoritative
 * gameplay state, do not decide leaderboard eligibility and are not a transport
 * for HTML, CSS, layout, arbitrary prose or executable UI. Games resolve labels
 * from their own localization resources; Aviarium owns rendering and falls back
 * to platform facts when historical data has none.
 */
export const presentationFactsVersion = 1

/** A stable, namespaced fact key such as `score`, `moves` or `zip.hintsUsed`. */
export const presentationFactKeyPattern = /^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9-]+)*$/

/** A language-independent token value. It never contains markup or prose. */
export const presentationFactTokenPattern = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/

const factValue = z.union([
  z.boolean(),
  z.number().finite().min(-Number.MAX_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
  z.string().min(1).max(64).regex(presentationFactTokenPattern),
])

export const presentationFactSchema = z.strictObject({
  key: z.string().min(1).max(64).regex(presentationFactKeyPattern),
  value: factValue,
  /** How the platform formats the value; defaults to number for numbers, text otherwise. */
  format: z.enum(['number', 'time', 'text']).optional(),
})

export const presentationFactsSchema = z.strictObject({
  version: z.literal(presentationFactsVersion),
  facts: z.array(presentationFactSchema).max(16),
}).superRefine((value, context) => {
  const keys = new Set<string>()
  for (const fact of value.facts) {
    if (keys.has(fact.key)) {
      context.addIssue({
        code: 'custom',
        path: ['facts'],
        message: 'duplicate presentation fact key: ' + fact.key,
      })
    }
    keys.add(fact.key)
  }
})

export type PresentationFact = z.infer<typeof presentationFactSchema>
export type PresentationFacts = z.infer<typeof presentationFactsSchema>

export function emptyPresentationFacts(): PresentationFacts {
  return { version: presentationFactsVersion, facts: [] }
}
