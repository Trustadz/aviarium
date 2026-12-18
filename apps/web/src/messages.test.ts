import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dutch } from './messages.js'

test('Dutch top-bar actions stay compact', () => {
  assert.equal(dutch['Auto solve'], 'Auto oplos')
  assert.equal(dutch.Reset, 'Reset')
  assert.equal(dutch.Share, 'Delen')
  assert.equal(dutch.Pause, 'Pauze')
})
