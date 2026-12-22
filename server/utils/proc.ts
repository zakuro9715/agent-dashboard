import { readdir, readFile, readlink } from 'node:fs/promises'

/** Start time in clock ticks since boot, or null when the process is gone. */
export async function processStartTime (pid: number): Promise<string | null> {
  try {
    const stat = await readFile(`/proc/${pid}/stat`, 'utf8')
    // The command name (field 2) may contain spaces, so split after its closing paren.
    return stat.slice(stat.lastIndexOf(')') + 2).split(' ', 20)[19] ?? null
  } catch {
    return null
  }
}

/** Paths of the files held open by processes with the given command name. */
export async function openFilesOf (command: string): Promise<string[]> {
  const pids = (await readdir('/proc')).filter(name => /^\d+$/.test(name))
  const files = await Promise.all(pids.map(async pid => {
    // Processes can exit during the scan, and other users' processes are unreadable.
    try {
      const comm = await readFile(`/proc/${pid}/comm`, 'utf8')
      if (comm.trim() !== command) {return []}
      const fds = await readdir(`/proc/${pid}/fd`)
      return await Promise.all(fds.map(fd => readlink(`/proc/${pid}/fd/${fd}`).catch(() => '')))
    } catch {
      return []
    }
  }))
  return [...new Set(files.flat().filter(Boolean))]
}
