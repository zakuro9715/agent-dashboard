import assert from 'node:assert/strict'
import { test } from 'node:test'
import { agyEntries, agyStatus } from '../server/utils/agents/agy.ts'
import { claudeEntries, claudeStatus } from '../server/utils/agents/claude.ts'
import { codexEntries, codexStatus } from '../server/utils/agents/codex.ts'
import { limitEntry } from '../server/utils/agents/index.ts'
import { parseJsonl } from '../server/utils/jsonl.ts'

test('parseJsonl skips an incomplete last line', () => {
  assert.deepEqual(parseJsonl('{"a":1}\n\n{"b":'), [{ a: 1 }])
})

test('claude: pairs tools by id and hides meta and sidechain records', () => {
  const entries = claudeEntries([
    { type: 'user', message: { content: '<command-name>/plan</command-name><command-args>do it</command-args>' } },
    { type: 'user', message: { content: '<local-command-stdout>ok</local-command-stdout>' } },
    { type: 'user', isMeta: true, message: { content: 'hidden' } },
    { type: 'assistant', isSidechain: true, message: { content: [{ type: 'text', text: 'hidden' }] } },
    {
      type: 'assistant',
      message: {
        content: [
          { type: 'thinking', thinking: 'hidden' },
          { type: 'text', text: 'Working' },
          { type: 'tool_use', id: 'a', name: 'Bash', input: { command: 'ls' } },
          { type: 'tool_use', id: 'b', name: 'Read', input: { file_path: '/x' } },
        ],
      },
    },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'b', content: [{ type: 'text', text: 'B' }], is_error: true }] } },
    { type: 'user', message: { content: [{ type: 'tool_result', tool_use_id: 'a', content: 'A' }] } },
  ])
  assert.deepEqual(entries.map(entry => entry.type === 'message' ? entry.text : [entry.summary, entry.output, entry.isError]), [
    '/plan do it', 'Working', ['ls', 'A', false], ['/x', 'B', true],
  ])
  assert.equal(claudeStatus('busy'), 'busy')
  assert.equal(claudeStatus('something-new'), 'unknown')
})

test('codex: reads messages and tools', () => {
  const entries = codexEntries([
    { type: 'response_item', payload: { type: 'message', role: 'developer', content: [{ type: 'input_text', text: 'hidden' }] } },
    { type: 'event_msg', payload: { type: 'item_completed', item: { type: 'UserMessage', content: [{ type: 'text', text: 'Hi' }] } } },
    { type: 'event_msg', payload: { type: 'agent_message', message: 'Old format' } },
    { type: 'response_item', payload: { type: 'function_call', call_id: 'a', name: 'sleep', arguments: '{"cmd":"wait"}' } },
    { type: 'response_item', payload: { type: 'function_call_output', call_id: 'a', output: 'done' } },
  ])
  assert.deepEqual(entries.map(entry => entry.type === 'message' ? [entry.role, entry.text] : [entry.summary, entry.output]), [
    ['user', 'Hi'], ['assistant', 'Old format'], ['wait', 'done'],
  ])
})

test('codex: is busy only while the last turn is open', () => {
  const event = (type: string) => ({ type: 'event_msg', payload: { type } })
  assert.equal(codexStatus([]), 'idle')
  assert.equal(codexStatus([event('task_complete'), event('task_started'), event('token_count')]), 'busy')
  assert.equal(codexStatus([event('task_started'), event('task_complete')]), 'idle')
  assert.equal(codexStatus([event('task_started'), event('turn_aborted')]), 'idle')
})

test('agy: pairs results in call order and extracts the request', () => {
  const entries = agyEntries([
    { type: 'USER_INPUT', content: '<USER_REQUEST>\nHi\n</USER_REQUEST>\n<ADDITIONAL_METADATA>x</ADDITIONAL_METADATA>' },
    { type: 'PLANNER_RESPONSE', source: 'MODEL', tool_calls: [{ name: 'read_file', args: { Path: 'a' } }, { name: 'read_file', args: { Path: 'b' } }] },
    { type: 'GENERIC', source: 'MODEL', status: 'DONE', content: 'A' },
    { type: 'SYSTEM_MESSAGE', source: 'SYSTEM', content: 'hidden' },
    { type: 'GENERIC', source: 'MODEL', status: 'ERROR', content: 'B' },
  ])
  assert.deepEqual(entries.map(entry => entry.type === 'message' ? entry.text : [entry.summary, entry.output, entry.isError]), [
    'Hi', ['a', 'A', false], ['b', 'B', true],
  ])
})

test('agy: derives the status from the last record', () => {
  const planner = (status: string, ...names: string[]) =>
    ({ type: 'PLANNER_RESPONSE', status, tool_calls: names.map(name => ({ name })) })
  assert.equal(agyStatus([]), 'idle')
  assert.equal(agyStatus([planner('DONE'), { type: 'CHECKPOINT', status: 'DONE' }]), 'idle')
  assert.equal(agyStatus([planner('DONE', 'read_file')]), 'busy')
  assert.equal(agyStatus([planner('DONE', 'ask_question')]), 'waiting')
  assert.equal(agyStatus([planner('CANCELED', 'read_file')]), 'idle')
  assert.equal(agyStatus([planner('DONE'), { type: 'USER_INPUT', status: 'DONE' }]), 'busy')
})

test('limitEntry marks truncated tool text', () => {
  const entry = limitEntry({ id: '1', type: 'tool', name: 'x', summary: '', input: 'short', output: 'y'.repeat(20_001) })
  assert.ok(entry.type === 'tool')
  assert.equal(entry.output?.length, 20_000)
  assert.equal(entry.outputTruncated, true)
  assert.equal(entry.inputTruncated, false)
})
