import { DatabaseSync } from 'node:sqlite'

/** Runs a query for one row, returning undefined when the database is missing, locked or changed. */
export function queryRow (path: string, sql: string, param: string): Record<string, unknown> | undefined {
  let db: DatabaseSync | undefined
  try {
    db = new DatabaseSync(path, { readOnly: true })
    return db.prepare(sql).get(param)
  } catch {
    return undefined
  } finally {
    db?.close()
  }
}
