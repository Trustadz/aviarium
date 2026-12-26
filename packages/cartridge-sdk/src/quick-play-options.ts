import type { CartridgeOptionValue } from './manifest.js'

export type QuickPlayValues = Record<string, CartridgeOptionValue>
export interface QuickPlayOptionChoice {
  value: CartridgeOptionValue
  requires?: Readonly<Record<string, readonly CartridgeOptionValue[]>>
  /** Beta content: offered only while Show beta games is on. */
  beta?: boolean
}
export interface QuickPlayOptionField {
  key: string
  choices: readonly QuickPlayOptionChoice[]
  /** Conditional field visibility, reusing the choice `requires` declaration shape. */
  requires?: Readonly<Record<string, readonly CartridgeOptionValue[]>>
}
export interface QuickPlayDependencyError {
  code: string
  message: string
}
export interface QuickPlayOptionsOptions {
  /** When false, `beta: true` choices are not offerable. Defaults to true. */
  betaEnabled?: boolean
  /**
   * Require this field to be active and selected. Used to prove that a
   * conditionally visible choice can actually be offered in some assignment.
   */
  requireField?: string
}

function betaAllowed(choice: QuickPlayOptionChoice, options: QuickPlayOptionsOptions) {
  return options.betaEnabled !== false || !choice.beta
}

/**
 * Whether a `requires` declaration is satisfied by the currently active
 * selection. A referenced field must itself be active; stale values of hidden
 * fields never satisfy a dependency.
 */
function requiresSatisfied(
  requires: Readonly<Record<string, readonly CartridgeOptionValue[]>> | undefined,
  selection: QuickPlayValues,
  active: ReadonlySet<string>,
) {
  if (!requires) return true
  return Object.entries(requires).every(([key, allowed]) =>
    active.has(key) && selection[key] !== undefined && allowed.includes(selection[key]!))
}

/**
 * Active fields under a selection, respecting field-level `requires`
 * dependencies. Inactive fields' stored values are ignored. The fixed point
 * keeps this safe for any declaration order; validated manifests are acyclic.
 */
function activeFields(fields: readonly QuickPlayOptionField[], selection: QuickPlayValues) {
  const active = new Set<string>()
  let changed = true
  while (changed) {
    changed = false
    for (const field of fields) {
      if (active.has(field.key)) continue
      if (requiresSatisfied(field.requires, selection, active)) {
        active.add(field.key)
        changed = true
      }
    }
  }
  return active
}

/** Field dependencies from field-level visibility and every choice requirement. */
function fieldDependencies(field: QuickPlayOptionField): string[] {
  const dependencies = new Set<string>(Object.keys(field.requires ?? {}))
  for (const choice of field.choices) for (const key of Object.keys(choice.requires ?? {})) dependencies.add(key)
  return [...dependencies]
}

/**
 * Dependencies must be resolved before the fields that depend on them. Returns
 * undefined when the declaration is circular; validated manifests reject that.
 */
function dependencyOrder(fields: readonly QuickPlayOptionField[]): QuickPlayOptionField[] | undefined {
  const byKey = new Map(fields.map(field => [field.key, field]))
  const state = new Map<string, 1 | 2>()
  const order: QuickPlayOptionField[] = []
  let cycle = false
  function visit(field: QuickPlayOptionField) {
    if (cycle) return
    const current = state.get(field.key)
    if (current === 2) return
    if (current === 1) { cycle = true; return }
    state.set(field.key, 1)
    for (const dependency of fieldDependencies(field)) {
      const target = byKey.get(dependency)
      if (target) visit(target)
    }
    state.set(field.key, 2)
    order.push(field)
  }
  for (const field of fields) visit(field)
  return cycle ? undefined : order
}

/** Choices currently offerable given the other selected generation options. */
export function availableQuickPlayChoices(
  fields: readonly QuickPlayOptionField[], selection: QuickPlayValues,
  options: QuickPlayOptionsOptions = {},
): Map<string, Set<number>> {
  const active = activeFields(fields, selection)
  const available = new Map<string, Set<number>>()
  for (const field of fields) {
    const indices = new Set<number>()
    if (active.has(field.key)) {
      field.choices.forEach((choice, index) => {
        if (!betaAllowed(choice, options)) return
        if (requiresSatisfied(choice.requires, selection, active)) indices.add(index)
      })
    }
    available.set(field.key, indices)
  }
  return available
}

/**
 * Whether any complete active selection satisfies all declared dependencies.
 * Values for fields that are inactive under the resulting selection are
 * ignored (for example a hidden Grid size default on Classic Nonograms).
 */
export function quickPlayOptionsSatisfiable(
  fields: readonly QuickPlayOptionField[], fixed: QuickPlayValues = {},
  options: QuickPlayOptionsOptions = {},
): boolean {
  const order = dependencyOrder(fields)
  if (!order) return false
  const ordered = order
  const selection: QuickPlayValues = {}
  function assign(index: number): boolean {
    if (index === ordered.length)
      return options.requireField === undefined || selection[options.requireField] !== undefined
    const field = ordered[index]!
    const active = new Set(Object.keys(selection))
    if (!requiresSatisfied(field.requires, selection, active)) return assign(index + 1)
    const fixedValue = fixed[field.key]
    const candidates = field.choices.filter(choice =>
      betaAllowed(choice, options) &&
      (fixedValue === undefined || choice.value === fixedValue) &&
      requiresSatisfied(choice.requires, selection, active))
    for (const choice of candidates) {
      selection[field.key] = choice.value
      if (assign(index + 1)) return true
      delete selection[field.key]
    }
    return false
  }
  return assign(0)
}

/** A selection is valid when every active field has an available selected choice. */
export function quickPlaySelectionIsValid(
  fields: readonly QuickPlayOptionField[], selection: QuickPlayValues,
  options: QuickPlayOptionsOptions = {},
): boolean {
  const active = activeFields(fields, selection)
  return fields.every(field => {
    if (!active.has(field.key)) return true
    const selected = selection[field.key]
    const choice = field.choices.find(item => item.value === selected)
    if (!choice || !betaAllowed(choice, options)) return false
    return requiresSatisfied(choice.requires, selection, active)
  })
}

function desiredValue(field: QuickPlayOptionField, defaults: QuickPlayValues, desired: QuickPlayValues) {
  return field.choices.find(choice => choice.value === desired[field.key]) ??
    field.choices.find(choice => choice.value === defaults[field.key]) ??
    field.choices[0]!
}

/** Stored state for a field that is currently hidden/inactive, preserving the user's remembered value. */
function rememberedValue(field: QuickPlayOptionField, defaults: QuickPlayValues, desired: QuickPlayValues) {
  return desiredValue(field, defaults, desired).value
}

/**
 * Preference order for an active field: current (desired/default/first) value,
 * then lower declared choices, then default, then every choice. This preserves
 * the approved nearest-valid-lower resolution semantics.
 */
function preferenceOrder(
  field: QuickPlayOptionField, defaults: QuickPlayValues, desired: QuickPlayValues,
): number[] {
  const currentIndex = field.choices.findIndex(choice => choice.value === desired[field.key])
  const fallback = field.choices.findIndex(choice => choice.value === defaults[field.key])
  const current = currentIndex >= 0 ? currentIndex : fallback >= 0 ? fallback : 0
  const order: number[] = []
  const add = (index: number) => { if (index >= 0 && !order.includes(index)) order.push(index) }
  add(current)
  for (let index = current - 1; index >= 0; index -= 1) add(index)
  add(fallback)
  for (let index = 0; index < field.choices.length; index += 1) add(index)
  return order
}

interface ResolveRequest {
  fields: readonly QuickPlayOptionField[]
  order: readonly QuickPlayOptionField[]
  defaults: QuickPlayValues
  desired: QuickPlayValues
  options: QuickPlayOptionsOptions
  forced?: { key: string; value: CartridgeOptionValue }
}

function solveSelection(request: ResolveRequest): QuickPlayValues | undefined {
  const { fields, order, defaults, desired, options, forced } = request
  const selection: QuickPlayValues = {}
  function assign(index: number): boolean {
    if (index === order.length)
      return forced === undefined || selection[forced.key] !== undefined
    const field = order[index]!
    const active = new Set(Object.keys(selection))
    if (!requiresSatisfied(field.requires, selection, active)) return assign(index + 1)
    const candidates = forced?.key === field.key
      ? field.choices.map((_, choiceIndex) => choiceIndex)
      : preferenceOrder(field, defaults, desired)
    for (const choiceIndex of candidates) {
      const choice = field.choices[choiceIndex]
      if (!choice) continue
      if (forced?.key === field.key && choice.value !== forced.value) continue
      if (!betaAllowed(choice, options)) continue
      if (!requiresSatisfied(choice.requires, selection, active)) continue
      selection[field.key] = choice.value
      if (assign(index + 1)) return true
      delete selection[field.key]
    }
    return false
  }
  if (!assign(0)) return undefined
  // Hidden/inactive fields keep their remembered value for the form state but
  // are not part of the active generation selection.
  return Object.fromEntries(fields.map(field => [
    field.key,
    selection[field.key] ?? rememberedValue(field, defaults, desired),
  ]))
}

/**
 * Resolve preferences in order, keeping the nearest valid lower choice when one
 * exists. Conditional fields that are not active are omitted from the
 * generation selection but keep their remembered value in the returned form
 * state; the caller decides which active fields to send to generation.
 */
export function resolveQuickPlayValues(
  fields: readonly QuickPlayOptionField[], defaults: QuickPlayValues, desired: QuickPlayValues,
  changedKey?: string, options: QuickPlayOptionsOptions = {},
): QuickPlayValues | undefined {
  if (!fields.length) return {}
  const order = dependencyOrder(fields)
  if (!order) return undefined
  const changed = changedKey ? fields.find(field => field.key === changedKey) : undefined
  if (changed) {
    const attempted = new Set<CartridgeOptionValue>()
    for (const choiceIndex of preferenceOrder(changed, defaults, desired)) {
      const choice = changed.choices[choiceIndex]
      if (!choice || attempted.has(choice.value) || !betaAllowed(choice, options)) continue
      attempted.add(choice.value)
      const resolved = solveSelection({
        fields, order, defaults, desired, options, forced: { key: changed.key, value: choice.value },
      })
      if (resolved) return resolved
    }
  }
  return solveSelection({ fields, order, defaults, desired, options })
}

function requireError(
  fields: readonly QuickPlayOptionField[], field: QuickPlayOptionField,
  requires: Readonly<Record<string, readonly CartridgeOptionValue[]>> | undefined,
): QuickPlayDependencyError | undefined {
  const byKey = new Map(fields.map(item => [item.key, item]))
  for (const [key, values] of Object.entries(requires ?? {})) {
    if (key === field.key) {
      return { code: 'option_dependency_self', message: 'option ' + field.key + ' cannot require itself' }
    }
    const target = byKey.get(key)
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
  return undefined
}

/** Cross-field checks for the approved `requires` and beta declarations. */
export function validateQuickPlayDependencies(
  fields: readonly QuickPlayOptionField[], defaults: QuickPlayValues = {},
): QuickPlayDependencyError | undefined {
  const fieldsByKey = new Map(fields.map(field => [field.key, field]))
  for (const field of fields) {
    const fieldError = requireError(fields, field, field.requires)
    if (fieldError) return fieldError
    for (const choice of field.choices) {
      const choiceError = requireError(fields, field, choice.requires)
      if (choiceError) return choiceError
    }
  }
  const edges = new Map<string, Set<string>>()
  for (const field of fields) {
    edges.set(field.key, new Set(fieldDependencies(field).filter(key => fieldsByKey.has(key) && key !== field.key)))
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
      if (!quickPlayOptionsSatisfiable(fields, { [field.key]: choice.value },
        { betaEnabled: true, requireField: field.key })) {
        return { code: 'option_dependency_unsatisfiable',
          message: 'option ' + field.key + ' choice ' + String(choice.value) + ' cannot satisfy its dependencies' }
      }
    }
  }
  if (Object.keys(defaults).length && (
    !quickPlayOptionsSatisfiable(fields, defaults, { betaEnabled: true }) ||
    !quickPlayOptionsSatisfiable(fields, defaults, { betaEnabled: false })
  )) {
    return { code: 'option_dependency_unsatisfiable_defaults',
      message: 'Quick Play defaults cannot satisfy their dependencies' }
  }
  return undefined
}
