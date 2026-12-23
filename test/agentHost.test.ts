import assert from 'node:assert/strict'
import { chmod, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { renamePane } from '../app/utils/panes.ts'
import { agentEnvironment, closeHostedAgents, currentId, hostAgent, hostedAgents, StartError } from '../server/utils/agentHost.ts'
import { startAgent } from '../server/utils/agents/index.ts'
import { sendToTerminal } from '../server/utils/sendText.ts'

// Echoes what it gets, asks for marked pastes and the mouse, and shows whether tmux is around.
const PROGRAM = String.raw`#!/usr/bin/env node
process.stdout.write('\x1b]0;my title\x07\x1b[?2004h\x1b[?1003h\x1b[?1006h\x1b[?25l' + JSON.stringify([process.argv.slice(2), process.env.TMUX ?? null]) + '\r\n')
process.stdin.setRawMode(true)
process.stdin.on('data', data => {
  process.stdout.write('got ' + JSON.stringify(data.toString()) + '\r\n')
  if (data.toString() === 'q') process.exit()
})
`

test('hosts an agent without tmux', async () => {
  const directory = await realpath(await mkdtemp(join(tmpdir(), 'agents-dashboard-')))
  const { PATH, TMUX } = process.env
  try {
    await writeFile(join(directory, 'agy'), PROGRAM)
    await chmod(join(directory, 'agy'), 0o755)
    process.env.PATH = `${directory}:${PATH}`
    process.env.TMUX = '/tmp/none,1,0'

    const id = await hostAgent('agy', directory)
    const [host] = hostedAgents('agy')
    assert.ok(host)
    assert.equal(id, `pid-${host.terminal.pid}`)
    const { terminal } = host
    const shows = async (text: string) => {
      for (let i = 0; i < 100 && !(await terminal.capture()).includes(text); i++) {await sleep(50)}
      assert.ok((await terminal.capture()).includes(text), text)
    }
    await shows('[[],null]')
    assert.equal(terminal.title(), 'my title')

    await sendToTerminal(terminal.pid, 'line 1\nand a second line that is longer')
    await shows(String.raw`got "\u001b[200~line 1\nand a second line that is longer\u001b[201~"`)
    await shows(String.raw`got "\r"`)

    // A viewer that joins later gets the modes of the program too.
    const messages: string[] = []
    const view = terminal.attach(message => messages.push('data' in message ? message.data : message.type))
    await terminal.capture()
    for (const mode of ['?2004h', '?1003h', '?1006h', '?25l']) {assert.ok(messages[0]?.includes(mode), mode)}

    assert.equal(currentId('agy', id), id)
    host.id = 'session'
    assert.equal(currentId('agy', id), 'session')
    view.receive({ type: 'input', data: 'q' })
    for (let i = 0; i < 100 && hostedAgents('agy').length > 0; i++) {await sleep(50)}
    assert.deepEqual(hostedAgents('agy'), [])
    assert.equal(messages.at(-1), 'exit')

    process.env.PATH = '/none'
    await assert.rejects(hostAgent('codex', directory), new StartError('not-installed'))
  } finally {
    closeHostedAgents()
    Object.assign(process.env, { PATH, TMUX })
    if (TMUX === undefined) {delete process.env.TMUX}
    await rm(directory, { recursive: true })
  }
})

test('startAgent rejects what it cannot start', async () => {
  for (const cwd of ['relative', '/none/such', '/etc/hostname', undefined, '']) {
    await assert.rejects(startAgent({ kind: 'claude', cwd }), { reason: 'invalid-directory' })
  }
  await assert.rejects(startAgent({ kind: 'sh', cwd: '/' }), { reason: 'failed' })
  for (const resume of ['--dangerous', '../x', 3, null]) {
    await assert.rejects(startAgent({ kind: 'claude', cwd: '/', resume }), { reason: 'failed' })
  }
})

test('agents do not inherit the session of another agent', () => {
  const env = { PATH: '/bin', CLAUDE_CONFIG_DIR: '/c', CLAUDE_CODE_USE_BEDROCK: '1' }
  assert.deepEqual(agentEnvironment(env, '/own'), env)
  assert.deepEqual(
    agentEnvironment({ ...env, CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'x', TMUX: 'x' }, '/own'),
    { PATH: '/bin', CLAUDE_CONFIG_DIR: '/c' },
  )
})

test('renamePane keeps the place of a pane', () => {
  assert.deepEqual(renamePane({ keys: ['a', 'b'], active: 1 }, 'b', 'c'), { keys: ['a', 'c'], active: 1 })
  assert.deepEqual(renamePane({ keys: ['a', 'b'], active: 1 }, 'b', 'a'), { keys: ['a'], active: 0 })
  assert.deepEqual(renamePane({ keys: ['a'], active: 0 }, 'x', 'y'), { keys: ['a'], active: 0 })
})
