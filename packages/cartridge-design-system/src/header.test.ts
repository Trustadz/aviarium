import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  formatGameplayScore, formatGameplayTime, GameplayHeader, standardPlatformLabelKeys,
  StrategicHintTrigger,
} from './index.js'

test('the shared gameplay header exposes the standard elapsed-time format', () => {
  assert.equal(formatGameplayTime(0), '0:00')
  assert.equal(formatGameplayTime(42_000), '0:42')
  assert.equal(formatGameplayTime(134_000), '2:14')
  assert.equal(formatGameplayTime(-5_000), '0:00')
})

test('the shared gameplay header formats scores for the runtime locale', () => {
  assert.equal(formatGameplayScore(4096, 'en-US'), '4,096')
  assert.equal(formatGameplayScore(4096, 'nl-NL'), '4.096')
  assert.equal(typeof GameplayHeader, 'function')
})

test('the shared header renders optional timer and score without reserving absent stats', () => {
  const labels = { Time: 'Time', Score: 'Score', Best: 'Best' }
  const withStats = renderToStaticMarkup(createElement(GameplayHeader, {
    title: '2048', subtitle: 'Quick Play', timeMs: 201_000, score: 4096, labels, locale: 'en-US',
  }))
  assert.match(withStats, /cds-gameplay-header-stats/)
  assert.match(withStats, />3:21</)
  assert.match(withStats, /Score: 4,096/)
  assert.ok(withStats.indexOf('cds-gameplay-header-time') < withStats.indexOf('cds-gameplay-header-score'))
  assert.doesNotMatch(withStats, /cds-gameplay-header-best/)
  const withBest = renderToStaticMarkup(createElement(GameplayHeader, {
    title: '2048', subtitle: 'Quick Play', score: 4096, bestScore: 2048, labels, locale: 'en-US',
  }))
  assert.match(withBest, /Best: 2,048/)
  assert.ok(withBest.indexOf('cds-gameplay-header-score') < withBest.indexOf('cds-gameplay-header-best'))
  const noBest = renderToStaticMarkup(createElement(GameplayHeader, {
    title: '2048', subtitle: 'Quick Play', score: 4096, bestScore: null, labels, locale: 'en-US',
  }))
  assert.match(noBest, /Best: —/)
  const withoutStats = renderToStaticMarkup(createElement(GameplayHeader, { title: 'Game', labels }))
  assert.doesNotMatch(withoutStats, /cds-gameplay-header-stats/)
})

test('the shared hint trigger stays semantic without a visible cooldown number', () => {
  const labels = {
    Hint: 'Hint', 'Hint available in {count}s': 'Hint available in {count}s',
    'Hint, step {step} of {steps}': 'Hint, step {step} of {steps}',
  }
  const trigger = renderToStaticMarkup(createElement(StrategicHintTrigger, {
    labels, open: false, hasHint: false, coolingDown: true, cooldownRemainingMs: 8_000,
    cooldownDurationMs: 10_000, ariaDisabled: true, onClick: () => undefined,
  }))
  assert.match(trigger, /aria-disabled="true"/)
  assert.match(trigger, /aria-label="Hint available in 8s"/)
  assert.match(trigger, /cds-hint-trigger-fill/)
  assert.match(trigger, /width:20%/)
  assert.doesNotMatch(trigger, /cds-hint-trigger-time|>8s</)
  const openTrigger = renderToStaticMarkup(createElement(StrategicHintTrigger, {
    labels, open: true, hasHint: true, coolingDown: true, cooldownRemainingMs: 8_000,
    cooldownDurationMs: 10_000, onClick: () => undefined,
  }))
  assert.doesNotMatch(openTrigger, /cds-hint-trigger-fill/, 'the panel-active state replaces the closed fill')
  const staged = renderToStaticMarkup(createElement(StrategicHintTrigger, {
    labels, open: false, hasHint: true, step: 2, steps: 4, coolingDown: false, onClick: () => undefined,
  }))
  assert.match(staged, /aria-label="Hint, step 2 of 4"/)
})

test('shared labels provide the header vocabulary and keep the compatibility label', () => {
  const labels: readonly string[] = standardPlatformLabelKeys
  assert.ok(labels.includes('Score'))
  assert.ok(labels.includes('Best'))
  assert.ok(labels.includes('Time'))
  assert.ok(labels.includes('Undo'))
  assert.ok(labels.includes('Undo move'))
  assert.ok(labels.includes('Classic'))
  assert.ok(labels.includes('Color'))
})
