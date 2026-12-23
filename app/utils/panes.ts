export const MAX_PANES = 4

export interface Panes {
  /** Agent keys in the order of the panes, without duplicates */
  keys: string[]
  /** Index of the pane that the agent lists act on */
  active: number
}

type QueryValue = string | null | undefined | (string | null)[]

export function parsePanes (agent: QueryValue, active: QueryValue): Panes {
  const keys = [...new Set([agent].flat())].filter(key => typeof key === 'string' && key.includes(':')).slice(0, MAX_PANES) as string[]
  const index = Number(active)
  return { keys, active: Number.isInteger(index) && index > 0 && index < keys.length ? index : 0 }
}

/** Shows an agent in the active pane or in a new one. An agent that is already open only becomes active. */
export function openPane ({ keys, active }: Panes, key: string, newPane = false): Panes {
  if (keys.includes(key)) {return { keys, active: keys.indexOf(key) }}
  if (keys.length === 0 || (newPane && keys.length < MAX_PANES)) {
    return { keys: [...keys, key], active: keys.length }
  }
  return { keys: keys.with(active, key), active }
}

export function closePane ({ keys, active }: Panes, key: string): Panes {
  const index = keys.indexOf(key)
  if (index === -1) {return { keys, active }}
  const rest = keys.toSpliced(index, 1)
  return { keys: rest, active: Math.max(0, Math.min(index < active ? active - 1 : active, rest.length - 1)) }
}

/** Splits wide windows into more columns, so that each session stays readable. */
export function paneColumns (count: number, width: number): number {
  const limit = width >= 2400 ? 4 : (width >= 1600 ? 3 : 2)
  // Four panes look better as two even rows than as three and one.
  return count === 4 && limit === 3 ? 2 : Math.max(1, Math.min(count, limit))
}
