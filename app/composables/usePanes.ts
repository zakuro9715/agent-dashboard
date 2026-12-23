/** The agents shown side by side, kept in the URL as `?agent=kind:id&agent=kind:id&active=1`. */
export function usePanes () {
  const router = useRouter()
  const current = () => {
    const { agent, active } = router.currentRoute.value.query
    return parsePanes(agent, active)
  }

  const panes = computed(current)
  const selectedKey = computed(() => panes.value.keys[panes.value.active] ?? null)
  /** Marked in the lists. A single pane needs no mark besides the selection. */
  const openKeys = computed(() => panes.value.keys.length > 1 ? panes.value.keys : [])

  function update (next: Panes) {
    const { keys, active } = current()
    if (next.active === active && next.keys.join(',') === keys.join(',')) {return}
    router.replace({
      query: { ...router.currentRoute.value.query, agent: next.keys, active: next.active > 0 ? String(next.active) : undefined },
    })
  }

  return {
    panes,
    selectedKey,
    openKeys,
    select: (key: string, newPane = false) => update(openPane(current(), key, newPane)),
    toggleAll: (keys: string[]) => update(togglePanes(current(), keys)),
    close: (key: string) => update(closePane(current(), key)),
    rename: (key: string, next: string) => update(renamePane(current(), key, next)),
  }
}
