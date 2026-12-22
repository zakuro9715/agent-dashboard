import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agyLimits, claudeLimits, codexLimits } from '../server/utils/usage.ts'

test('claudeLimits reads the text of /usage', () => {
  const text = [
    'You are currently using your subscription', '',
    'Current session: 28% used · 4h 11m of 5h · resets Dec 31, 9:20am (Asia/Tokyo)',
    'Current week (all models): 4% used · day 1 of 7 · resets Jan 2, 1am (Asia/Tokyo)',
    'Current week (Opus only): 0% used', '',
    'Last 24h · 194 requests', '  71%  Start fresh',
  ].join('\n')
  assert.deepEqual(claudeLimits(text, new Date(2026, 11, 31, 8)), [
    { group: undefined, windowMinutes: 300, usedPercent: 28, resetsAt: new Date(2026, 11, 31, 9, 20).getTime() },
    { group: undefined, windowMinutes: 10_080, usedPercent: 4, resetsAt: new Date(2027, 0, 2, 1).getTime() },
    { group: 'Opus only', windowMinutes: 10_080, usedPercent: 0, resetsAt: undefined },
  ])
})

test('codexLimits skips missing windows', () => {
  const rateLimits = { limitName: null, primary: { usedPercent: 34, windowDurationMins: 300, resetsAt: 100 }, secondary: null }
  const limits = [{ group: undefined, windowMinutes: 300, usedPercent: 34, resetsAt: 100_000 }]
  assert.deepEqual(codexLimits({ rateLimits, rateLimitsByLimitId: { codex: rateLimits } }), limits)
  assert.deepEqual(codexLimits({ rateLimits, rateLimitsByLimitId: null }), limits)
})

test('agyLimits turns the remaining fraction into usage', () => {
  const buckets = [{ window: 'weekly', remaining_fraction: 0.39, reset_time: '2026-12-28T08:33:32Z' }, { window: '5h', remaining_fraction: 1 }]
  assert.deepEqual(agyLimits({ command: { data: { groups: [{ name: 'Gemini', buckets }] } } }), [
    { group: 'Gemini', windowMinutes: 300, usedPercent: 0, resetsAt: undefined },
    { group: 'Gemini', windowMinutes: 10_080, usedPercent: 61, resetsAt: Date.parse('2026-12-28T08:33:32Z') },
  ])
  assert.deepEqual(agyLimits({}), [])
})
