import assert from 'node:assert/strict'
import test from 'node:test'
import { formatResultValue } from './result-format.js'

test('result formatting separates times from numeric measures', () => {
  assert.equal(formatResultValue(259_000, 'time'), '4:19')
  assert.equal(formatResultValue(1_240, 'number', 'en'), '1,240')
  assert.equal(formatResultValue(24, 'number', 'en'), '24')
})
