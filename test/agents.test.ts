import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { agyEntries, agyStatus } from '../server/utils/agents/agy.ts'
import { claudeEntries, claudeStatus } from '../server/utils/agents/claude.ts'
import { codexEntries, codexStatus } from '../server/utils/agents/codex.ts'
import { limitEntry, sendableText, sendToAgent } from '../server/utils/agents/index.ts'
import { parseJsonl } from '../server/utils/jsonl.ts'
import { isLocalRequest } from '../server/utils/localRequest.ts'
import { findRepository, worktreeRepository } from '../server/utils/repository.ts'
import { countEcho, countShellEcho, hasShellPrompt } from '../server/utils/tmux.ts'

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

test('sendableText trims text and rejects control characters', () => {
  assert.equal(sendableText(' /plan a\r\n\tb \n'), '/plan a\n\tb')
  for (const text of [undefined, 1, ' \n', 'a\u001B[201~b', 'a\u0003', 'a\u009Bb', 'x'.repeat(20_001)]) {
    assert.throws(() => sendableText(text), { reason: 'invalid-text' })
  }
})

test('countEcho finds wrapped text and long paste placeholders', () => {
  const text = 'first line\nplease run the whole test suite again'
  assert.equal(countEcho('│ > nothing here │', text), 0)
  assert.equal(countEcho('│ please run the whole test su │\n│ ite again │', text), 1)
  assert.equal(countEcho('> [Pasted text #1 +20 lines]', text), 1)
})

test('isLocalRequest rejects other sites', () => {
  assert.ok(isLocalRequest('GET', 'localhost:3000'))
  assert.ok(isLocalRequest('POST', '127.0.0.1:3000', 'http://127.0.0.1:3000'))
  assert.ok(!isLocalRequest('GET', 'evil.example:3000'))
  assert.ok(!isLocalRequest('POST', 'localhost:3000'))
  assert.ok(!isLocalRequest('POST', 'localhost:3000', 'null'))
  assert.ok(!isLocalRequest('POST', 'localhost:3000', 'https://evil.example'))
  assert.ok(!isLocalRequest('POST', 'localhost:3000', 'http://localhost:4000'))
})

test('worktreeRepository resolves the main repository', () => {
  assert.equal(worktreeRepository('/r/.worktrees/a', 'gitdir: /r/.git/worktrees/a\n'), '/r')
  assert.equal(worktreeRepository('/r/.worktrees/a', 'gitdir: ../../.git/worktrees/a\n'), '/r')
  assert.equal(worktreeRepository('/w/a', 'gitdir: /r.git/worktrees/a\n'), '/r.git')
  assert.equal(worktreeRepository('/r/sub', 'gitdir: ../.git/modules/sub\n'), null)
})

test('findRepository searches the parent directories', async () => {
  const root = await mkdtemp(join(tmpdir(), 'agents-dashboard-'))
  try {
    await mkdir(join(root, 'repo/.git'), { recursive: true })
    await mkdir(join(root, 'repo/a/b'), { recursive: true })
    await mkdir(join(root, 'tree/c'), { recursive: true })
    await writeFile(join(root, 'tree/.git'), `gitdir: ${root}/repo/.git/worktrees/tree\n`)
    assert.equal(await findRepository(join(root, 'repo/a/b')), join(root, 'repo'))
    assert.equal(await findRepository(join(root, 'repo/deleted')), join(root, 'repo'))
    assert.equal(await findRepository(join(root, 'tree/c')), join(root, 'repo'))
    assert.equal(await findRepository(''), '')
  } finally {
    await rm(root, { recursive: true })
  }
})

test('claude: shows shell commands of the user with unescaped output', () => {
  const [entry, ...rest] = claudeEntries([
    { type: 'user', message: { content: '<bash-input>echo "<a>" && ls</bash-input>' } },
    { type: 'user', message: { content: '<bash-stdout>&lt;a&gt; &amp;lt;</bash-stdout><bash-stderr>oops</bash-stderr>' } },
  ])
  assert.deepEqual(rest, [])
  assert.ok(entry?.type === 'tool' && entry.byUser)
  assert.equal(entry.input, 'echo "<a>" && ls')
  assert.equal(entry.output, '<a> &lt;\noops')
})

test('codex: shows only the shell commands of the user', () => {
  const item = (source: string) => ({
    type: 'event_msg',
    payload: { type: 'item_completed', item: { type: 'CommandExecution', source, command: ['zsh', '-lc', 'false'], aggregated_output: 'x', exit_code: 1 } },
  })
  const entries = codexEntries([item('agent'), item('user_shell')])
  assert.equal(entries.length, 1)
  assert.ok(entries[0]?.type === 'tool' && entries[0].byUser && entries[0].isError)
  assert.equal(entries[0].input, 'false')
})

test('countShellEcho needs a shell prompt', () => {
  assert.equal(countShellEcho('───\n! ls -la\n  second\n───', 'ls -la\nsecond'), 1)
  assert.equal(countShellEcho('! [Pasted text #1 +9 lines]', 'ls'), 1)
  assert.equal(countShellEcho('> my draft!ls -la', 'ls -la'), 0)
  assert.equal(countShellEcho('> !ls -la', 'ls -la'), 0)
})

test('sendToAgent refuses an empty shell command', async () => {
  await assert.rejects(sendToAgent('claude', 'none', ' ! '), { reason: 'invalid-text' })
})

test('hasShellPrompt checks the input at the bottom', () => {
  assert.equal(hasShellPrompt('❯ hello\n───\n!\n───\n  ! for shell mode'), true)
  assert.equal(hasShellPrompt('───\n! Try "create a file"\n───'), true)
  assert.equal(hasShellPrompt('! ls\n  ⎿  a\n───\n❯ my draft!\n───'), false)
  assert.equal(hasShellPrompt('Do you want to proceed?\n  1. Yes'), false)
})
