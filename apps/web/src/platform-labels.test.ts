import assert from 'node:assert/strict'
import test from 'node:test'
import type { Translate } from './i18n.js'
import { platformLabelsFor } from './platform-labels.js'

test('platform labels reach the runtime as templates, not formatted prose', () => {
  const t: Translate = (message, values) => {
    for (const [, name] of message.matchAll(/\{(\w+)\}/g)) {
      if (values?.[name] === undefined) throw new Error('missing value for ' + name)
    }
    return message.replace(/\{(\w+)\}/g, (placeholder, name: string) =>
      values?.[name] !== undefined ? String(values[name]) : placeholder)
  }
  const labels = platformLabelsFor(t)
  assert.equal(labels['row {row}, column {column}'], 'row {row}, column {column}')
  assert.equal(labels['{mode} · {difficulty} · {width} × {height}'],
    '{mode} · {difficulty} · {width} × {height}')
  assert.equal(labels.Reset, 'Reset')
})
