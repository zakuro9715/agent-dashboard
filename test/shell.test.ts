import type { SessionEntry } from '../shared/types/agent.ts'
import assert from 'node:assert/strict'
import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import { setTimeout as sleep } from 'node:timers/promises'
import { shellEntry } from '../server/utils/agents/common.ts'
import { commandEntries, mergeCommands, runCommand, shellEnvironment, stopCommand } from '../server/utils/shell.ts'

async function finished (agent: string) {
  for (let i = 0; i < 100; i++) {
    const entry = commandEntries(agent)[0]!
    if (!entry.running) {return entry}
    await sleep(50)
  }
  throw new Error('The command is still running')
}

test('runCommand runs in the directory and keeps both outputs', async () => {
  const cwd = realpathSync(tmpdir())
  await runCommand('a', cwd, String.raw`pwd; printf '\033[31mred\033[0m\n' >&2; exit 3`)
  const { output, isError, byUser } = await finished('a')
  assert.deepEqual(output?.trim().split('\n').toSorted(), [cwd, 'red'].toSorted())
  assert.equal(isError, true)
  assert.equal(byUser, true)
  assert.deepEqual(commandEntries('b'), [])
})

test('stopCommand ends the command and what it started', async () => {
  await runCommand('stop', tmpdir(), 'sleep 60 & sleep 60; echo never')
  const [{ id, running }] = commandEntries('stop') as [{ id: string, running: boolean }]
  assert.equal(running, true)
  assert.equal(stopCommand(id), true)
  assert.equal((await finished('stop')).output, '')
  assert.equal(stopCommand(id), false)
})

test('runCommand rejects when the directory is gone', async () => {
  await assert.rejects(runCommand('gone', '/nonexistent/directory', 'pwd'))
  assert.deepEqual(commandEntries('gone'), [])
})

test('shellEnvironment leaves out the variables of this server', () => {
  assert.deepEqual(
    shellEnvironment({ HOME: '/h', PATH: '/p/node_modules/.bin:/usr/bin', NODE_ENV: 'production', PORT: '1', npm_command: 'x' }, '/p'),
    { HOME: '/h', PATH: '/usr/bin' },
  )
})

test('mergeCommands orders commands by time', () => {
  const message = (id: string, timestamp?: string): SessionEntry => ({ id, type: 'message', role: 'user', text: '', timestamp })
  const command = (id: string, timestamp: string) => shellEntry({ id, timestamp }, 'ls')
  const merged = mergeCommands(
    [message('1', '2026-01-01T00:00:01Z'), message('2'), message('3', '2026-01-01T00:00:03Z')],
    [command('a', '2026-01-01T00:00:02.000Z'), command('b', '2026-01-01T00:00:04.000Z')],
  )
  assert.deepEqual(merged.map(entry => entry.id), ['1', '2', 'a', '3', 'b'])
})
