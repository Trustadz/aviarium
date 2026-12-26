import assert from 'node:assert/strict'
import test from 'node:test'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import {
  formatGameplayScore, formatGameplayTime, GameplayHeader, standardPlatformLabelKeys,
  StrategicHintPanel, StrategicHintTrigger,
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
  const labels = { Time: 'Time', Score: 'Score' }
  const withStats = renderToStaticMarkup(createElement(GameplayHeader, {
    title: '2048', subtitle: 'Quick Play', timeMs: 201_000, score: 4096, labels, locale: 'en-US',
  }))
  assert.match(withStats, /cds-gameplay-header-stats/)
  assert.match(withStats, />3:21</)
  assert.match(withStats, /Score: 4,096/)
  assert.ok(withStats.indexOf('cds-gameplay-header-time') < withStats.indexOf('cds-gameplay-header-score'))
  const withoutStats = renderToStaticMarkup(createElement(GameplayHeader, { title: 'Game', labels }))
  assert.doesNotMatch(withoutStats, /cds-gameplay-header-stats/)
})

test('the shared hint panel keeps title, explanation and compact revealed-stage navigation', () => {
  const labels = {
    Hint: 'Hint', 'Close hint': 'Close hint', 'Hint available in {count}s': 'Hint available in {count}s',
    'Hint, step {step} of 3': 'Hint, step {step} of 3', 'Previous hint stage': 'Previous hint stage',
    'Next hint stage': 'Next hint stage', 'Reveal next hint stage': 'Reveal next hint stage',
  }
  const panel = renderToStaticMarkup(createElement(StrategicHintPanel, {
    labels, open: true, title: 'Hidden single', body: 'Find the one place.', step: 1, revealedStep: 1,
    coolingDown: true, remainingMs: 8_000, durationMs: 10_000,
    onStepChange: () => undefined, onRevealNext: () => false, onClose: () => undefined,
  }))
  assert.match(panel, /cds-hint-panel/)
  assert.match(panel, /cds-hint-panel-head/)
  assert.match(panel, /cds-hint-icon/)
  assert.match(panel, /Hidden single/)
  assert.match(panel, /cds-hint-panel-close/)
  assert.match(panel, /cds-hint-panel-content/)
  assert.match(panel, /aria-label="Previous hint stage"/)
  assert.match(panel, /aria-label="Reveal next hint stage\. Hint available in 8s"/)
  assert.match(panel, /cds-hint-ring/)
  assert.match(panel, /class="cds-button cds-button--quiet cds-hint-nav-button cds-hint-previous is-hidden"/)
  assert.equal((panel.match(/class="cds-hint-dot(?: |")/g) ?? []).length, 3)
  assert.match(panel, /aria-label="Close hint"/)
  assert.doesNotMatch(panel, /cds-hint-card|cds-hint-track|cds-hint-viewport|cds-hint-top|cds-hint-arrow|lucide-lock|cds-hint-grip|Hints used|No hints used|cds-hint-progress/)
  // The close is in the title row, not layered over the explanation.
  assert.ok(panel.indexOf('cds-hint-panel-close') < panel.indexOf('cds-hint-panel-content'))

  const revealedTwo = renderToStaticMarkup(createElement(StrategicHintPanel, {
    labels, open: true, title: 'Hidden single', body: 'Look at the highlighted cells.', step: 2, revealedStep: 2,
    coolingDown: true, remainingMs: 8_000, durationMs: 10_000,
    onStepChange: () => undefined, onRevealNext: () => false, onClose: () => undefined,
  }))
  assert.match(revealedTwo, /aria-label="Reveal next hint stage\. Hint available in 8s"/)
  assert.match(revealedTwo, /cds-hint-ring/, 'the cooldown ring stays on the forward control')
  assert.match(revealedTwo, /class="cds-button cds-button--quiet cds-hint-nav-button cds-hint-previous"/)
  assert.doesNotMatch(revealedTwo, /cds-hint-previous is-hidden/)
  assert.doesNotMatch(revealedTwo, /lucide-lock/)

  const finalStage = renderToStaticMarkup(createElement(StrategicHintPanel, {
    labels, open: true, title: 'Hidden single', body: 'Place it.', step: 3, revealedStep: 3,
    onClose: () => undefined,
  }))
  assert.doesNotMatch(finalStage, /cds-hint-progress/)
  // Hints never offer a button that applies the deduction or solves the cell.
  assert.doesNotMatch(finalStage, /cds-hint-apply|Apply deduction/)
  assert.match(finalStage, /class="cds-button cds-button--quiet cds-hint-nav-button cds-hint-next is-hidden"/)
  assert.doesNotMatch(finalStage, /class="cds-button cds-button--quiet cds-hint-nav-button cds-hint-previous is-hidden"/)
})

test('the shared hint trigger stays semantic without a visible cooldown number', () => {
  const labels = { Hint: 'Hint', 'Hint available in {count}s': 'Hint available in {count}s' }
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
})

test('shared labels provide the header vocabulary and keep the compatibility label', () => {
  const labels: readonly string[] = standardPlatformLabelKeys
  assert.ok(labels.includes('Score'))
  assert.ok(labels.includes('Time'))
  assert.ok(labels.includes('Undo'))
  assert.ok(labels.includes('Undo move'))
  assert.ok(labels.includes('Classic'))
  assert.ok(labels.includes('Color'))
})
