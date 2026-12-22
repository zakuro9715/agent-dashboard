import { readFile, stat } from 'node:fs/promises'

// Records come from other tools' private formats, so their shape is not guaranteed.
 
export type JsonRecord = Record<string, any>

interface CachedFile {
  mtimeMs: number
  size: number
  records: JsonRecord[]
}

const MAX_CACHED_FILES = 20
const cache = new Map<string, CachedFile>()

/** Skips lines that are not valid JSON objects, such as a last line still being written. */
export function parseJsonl (text: string): JsonRecord[] {
  const records: JsonRecord[] = []
  for (const line of text.split('\n')) {
    if (!line.trim()) {continue}
    try {
      const value = JSON.parse(line)
      if (value && typeof value === 'object') {records.push(value)}
    } catch {
      // incomplete line
    }
  }
  return records
}

export async function readJsonl (path: string): Promise<{ records: JsonRecord[], mtimeMs: number }> {
  const { mtimeMs, size } = await stat(path)
  let entry = cache.get(path)
  if (!entry || entry.mtimeMs !== mtimeMs || entry.size !== size) {
    entry = { mtimeMs, size, records: parseJsonl(await readFile(path, 'utf8')) }
  }
  // Re-insert so that the least recently used file is evicted first.
  cache.delete(path)
  cache.set(path, entry)
  if (cache.size > MAX_CACHED_FILES) {cache.delete(cache.keys().next().value!)}
  return entry
}
