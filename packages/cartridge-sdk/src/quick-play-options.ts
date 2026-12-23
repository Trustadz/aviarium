import type { CartridgeOptionValue } from './manifest.js'

export type QuickPlayValues = Record<string, CartridgeOptionValue>
export interface QuickPlayOptionChoice {
  value: CartridgeOptionValue
  requires?: Readonly<Record<string, readonly CartridgeOptionValue[]>>
}
export interface QuickPlayOptionField {
  key: string
  choices: readonly QuickPlayOptionChoice[]
}
export interface QuickPlayDependencyError {
  code: string
  message: string
}

function requiresValue(choice: QuickPlayOptionChoice, field: QuickPlayOptionField): readonly CartridgeOptionValue[] | undefined {
  return choice.requires?.[field.key]
}

/** Two choice assignments are compatible when neither requires a value the other does not provide. */
function compatible(
  leftField: QuickPlayOptionField, left: QuickPlayOptionChoice,
  rightField: QuickPlayOptionField, right: QuickPlayOptionChoice,
) {
  const fromLeft = requiresValue(left, rightField)
  if (fromLeft && !fromLeft.includes(right.value)) return false
  const fromRight = requiresValue(right, leftField)
  if (fromRight && !fromRight.includes(left.value)) return false
  return true
}

function initialDomains(fields: readonly QuickPlayOptionField[], fixed: QuickPlayValues) {
  const domains = new Map<string, QuickPlayOptionChoice[]>()
  for (const field of fields) {
    const fixedValue = fixed[field.key]
    const choices = fixedValue === undefined
      ? [...field.choices]
      : field.choices.filter(choice => choice.value === fixedValue)
    if (!choices.length) return undefined
    domains.set(field.key, choices)
  }
  return domains
}

function propagate(
  fields: readonly QuickPlayOptionField[], domains: Map<string, QuickPlayOptionChoice[]>,
) {
  let changed = true
  while (changed) {
    changed = false
    for (const field of fields) {
      const domain = domains.get(field.key)!
      if (domain.length !== 1) continue
      const sole = domain[0]!
      for (const other of fields) {
        if (other.key === field.key) continue
        const otherDomain = domains.get(other.key)!
        const filtered = otherDomain.filter(choice => compatible(field, sole, other, choice))
        if (!filtered.length) return false
        if (filtered.length !== otherDomain.length) {
          domains.set(other.key, filtered)
          changed = true
        }
      }
    }
  }
  return true
}

function search(fields: readonly QuickPlayOptionField[], domains: Map<string, QuickPlayOptionChoice[]>): boolean {
  if (!propagate(fields, domains)) return false
  let selected: QuickPlayOptionField | undefined
  for (const field of fields) {
    const domain = domains.get(field.key)!
    if (domain.length > 1 && (!selected || domain.length < domains.get(selected.key)!.length))
      selected = field
  }
  if (!selected) return true
  for (const choice of [...domains.get(selected.key)!]) {
    const next = new Map([...domains.entries()].map(([key, value]) => [key, [...value]]))
    next.set(selected.key, [choice])
    if (search(fields, next)) return true
  }
  return false
}

/** Whether any complete Quick Play selection satisfies all declared dependencies. */
export function quickPlayOptionsSatisfiable(
  fields: readonly QuickPlayOptionField[], fixed: QuickPlayValues = {},
): boolean {
  const domains = initialDomains(fields, fixed)
  if (!domains) return false
  return search(fields, domains)
}

/** Choices currently offerable given the other selected generation options. */
export function availableQuickPlayChoices(
  fields: readonly QuickPlayOptionField[], selection: QuickPlayValues,
): Map<string, Set<number>> {
  const fieldsByKey = new Map(fields.map(field => [field.key, field]))
  const available = new Map<string, Set<number>>()
  for (const field of fields) {
    const indices = new Set<number>()
    field.choices.forEach((choice, index) => {
      const requirements = Object.entries(choice.requires ?? {})
      const satisfied = requirements.every(([key, allowed]) => {
        const target = fieldsByKey.get(key)
        if (!target) return false
        const selected = selection[key]
        return selected !== undefined && allowed.includes(selected)
      })
      if (satisfied) indices.add(index)
    })
    available.set(field.key, indices)
  }
  return available
}

/** A selection is valid when every selected choice and every dependency is satisfied. */
export function quickPlaySelectionIsValid(
  fields: readonly QuickPlayOptionField[], selection: QuickPlayValues,
): boolean {
  return fields.every(field => {
    const selected = selection[field.key]
    const choice = field.choices.find(item => item.value === selected)
    if (!choice) return false
    return Object.entries(choice.requires ?? {}).every(([key, allowed]) =>
      selection[key] !== undefined && allowed.includes(selection[key]!))
  })
}

function desiredChoice(
  field: QuickPlayOptionField, desired: QuickPlayValues, defaults: QuickPlayValues,
): QuickPlayOptionChoice {
  return field.choices.find(choice => choice.value === desired[field.key]) ??
    field.choices.find(choice => choice.value === defaults[field.key]) ??
    field.choices[0]!
}

/** Resolve preferences in order, keeping the nearest valid lower choice when one exists. */
export function resolveQuickPlayValues(
  fields: readonly QuickPlayOptionField[], defaults: QuickPlayValues, desired: QuickPlayValues,
  changedKey?: string,
): QuickPlayValues | undefined {
  if (!fields.length) return {}
  const byKey = new Map(fields.map(field => [field.key, field]))
  const priority = [
    ...(changedKey && byKey.has(changedKey) ? [byKey.get(changedKey)!] : []),
    ...fields.filter(field => field.key !== changedKey),
  ]
  const resolved: QuickPlayValues = {}
  for (const field of priority) {
    const current = desiredChoice(field, desired, defaults)
    const currentIndex = field.choices.findIndex(choice => choice === current)
    const defaultIndex = field.choices.findIndex(choice => choice.value === defaults[field.key])
    const order: number[] = []
    const add = (index: number) => { if (index >= 0 && !order.includes(index)) order.push(index) }
    add(currentIndex)
    for (let index = currentIndex - 1; index >= 0; index -= 1) add(index)
    add(defaultIndex)
    for (let index = 0; index < field.choices.length; index += 1) add(index)
    const selected = order.find(index =>
      quickPlayOptionsSatisfiable(fields, { ...resolved, [field.key]: field.choices[index]!.value }))
    if (selected === undefined) return undefined
    resolved[field.key] = field.choices[selected]!.value
  }
  return resolved
}

/** Cross-field checks for the approved optional per-choice `requires` declaration. */
export function validateQuickPlayDependencies(
  fields: readonly QuickPlayOptionField[], defaults: QuickPlayValues = {},
): QuickPlayDependencyError | undefined {
  const fieldsByKey = new Map(fields.map(field => [field.key, field]))
  for (const field of fields) {
    for (const choice of field.choices) {
      for (const [key, values] of Object.entries(choice.requires ?? {})) {
        if (key === field.key) {
          return { code: 'option_dependency_self', message: 'option ' + field.key + ' cannot require itself' }
        }
        const target = fieldsByKey.get(key)
        if (!target) {
          return { code: 'option_dependency_unknown_field',
            message: 'option ' + field.key + ' requires undeclared option ' + key }
        }
        for (const value of values) {
          if (!target.choices.some(item => item.value === value)) {
            return { code: 'option_dependency_invalid_value',
              message: 'option ' + field.key + ' requires invalid value ' + String(value) + ' for ' + key }
          }
        }
      }
    }
  }
  const edges = new Map<string, Set<string>>()
  for (const field of fields) {
    const targets = new Set<string>()
    for (const choice of field.choices) for (const key of Object.keys(choice.requires ?? {})) targets.add(key)
    edges.set(field.key, targets)
  }
  const visiting = new Set<string>()
  const visited = new Set<string>()
  const visit = (key: string): boolean => {
    if (visiting.has(key)) return true
    if (visited.has(key)) return false
    visiting.add(key)
    for (const next of edges.get(key) ?? []) if (visit(next)) return true
    visiting.delete(key)
    visited.add(key)
    return false
  }
  for (const field of fields) {
    if (visit(field.key)) {
      return { code: 'option_dependency_cycle', message: 'Quick Play option dependencies must not be circular (' + field.key + ')' }
    }
  }
  for (const field of fields) {
    for (const choice of field.choices) {
      if (!quickPlayOptionsSatisfiable(fields, { [field.key]: choice.value })) {
        return { code: 'option_dependency_unsatisfiable',
          message: 'option ' + field.key + ' choice ' + String(choice.value) + ' cannot satisfy its dependencies' }
      }
    }
  }
  if (Object.keys(defaults).length && !quickPlayOptionsSatisfiable(fields, defaults)) {
    return { code: 'option_dependency_unsatisfiable_defaults',
      message: 'Quick Play defaults cannot satisfy their dependencies' }
  }
  return undefined
}
