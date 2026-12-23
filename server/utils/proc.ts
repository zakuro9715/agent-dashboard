import { readdir, readFile, readlink } from 'node:fs/promises'
import { uptime } from 'node:os'

/** Fields of /proc/<pid>/stat from the third one on, or null when the process is gone. */
async function statFields (pid: number): Promise<string[] | null> {
  try {
    const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
    // The command name (field 2) may contain spaces, so split after its closing paren.
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ')
  } catch {
    return null
  }
}

/** Start time in clock ticks since boot, or null when the process is gone. */
export async function processStartTime (pid: number): Promise<string | null> {
  return (await statFields(pid))?.[19] ?? null
}

/** Start time in Unix milliseconds, which can be some seconds off. */
export async function processStartDate (pid: number): Promise<number> {
  // Linux always reports 100 ticks per second here.
  return Date.now() - uptime() * 1000 + Number(await processStartTime(pid) ?? 0) * 10
}

/** Whether the process receives the input of its terminal, rather than being suspended behind another one. */
export async function isForeground (pid: number): Promise<boolean> {
  const fields = await statFields(pid)
  return !!fields && fields[2] === fields[5]
}

export interface OpenFile {
  pid: number
  path: string
}

/** Processes with the given command name that read from a terminal, and their directories. */
export async function terminalProcessesOf (command: string): Promise<{ pid: number, cwd: string }[]> {
  const pids = (await readdir('/proc')).filter(name => /^\d+$/.test(name)).map(Number)
  const processes = await Promise.all(pids.map(async pid => {
    try {
      if ((await readFile(`/proc/${pid}/comm`, 'utf8')).trim() !== command) {return []}
      const [input, cwd] = await Promise.all([readlink(`/proc/${pid}/fd/0`), readlink(`/proc/${pid}/cwd`)])
      return input.startsWith('/dev/pts/') ? [{ pid, cwd }] : []
    } catch {
      return []
    }
  }))
  return processes.flat()
}

/** Files held open by processes with the given command name. */
export async function openFilesOf (command: string): Promise<OpenFile[]> {
  const pids = (await readdir('/proc')).filter(name => /^\d+$/.test(name)).map(Number)
  const files = await Promise.all(pids.map(async pid => {
    // Processes can exit during the scan, and other users' processes are unreadable.
    try {
      const comm = await readFile(`/proc/${pid}/comm`, 'utf8')
      if (comm.trim() !== command) {return []}
      const fds = await readdir(`/proc/${pid}/fd`)
      const paths = await Promise.all(fds.map(fd => readlink(`/proc/${pid}/fd/${fd}`).catch(() => '')))
      return [...new Set(paths)].filter(Boolean).map(path => ({ pid, path }))
    } catch {
      return []
    }
  }))
  return files.flat()
}

/** Processes that the dashboard started itself, which are not agents of the user. */
export const ownProcesses = new Set<number>()
