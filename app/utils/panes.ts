export const MAX_PANES = 12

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

/** Shows an agent under its new key in the same pane. */
export function renamePane ({ keys, active }: Panes, key: string, next: string): Panes {
  if (!keys.includes(key)) {return { keys, active }}
  if (keys.includes(next)) {return closePane({ keys, active }, key)}
  return { keys: keys.with(keys.indexOf(key), next), active }
}

/** Shows exactly these agents. When they are what is open already, goes back to the active one alone. */
export function togglePanes ({ keys, active }: Panes, group: string[]): Panes {
  const next = group.slice(0, MAX_PANES)
  const selected = keys[active]
  if (selected && next.length > 1 && isShowing(keys, next)) {return { keys: [selected], active: 0 }}
  return { keys: next, active: Math.max(0, next.indexOf(selected ?? '')) }
}

/** Whether the panes show the whole group and nothing else. */
export function isShowing (keys: string[], group: string[]): boolean {
  const shown = group.slice(0, MAX_PANES)
  return keys.length === shown.length && shown.every(key => keys.includes(key))
}
