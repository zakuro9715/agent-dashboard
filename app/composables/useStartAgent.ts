interface StartOptions {
  kind: AgentKind
  cwd: string
  /** Session to continue */
  resume?: string
  /** Ends the process that has the session open */
  takeover?: boolean
}

/** Starts agents in a terminal of the dashboard. */
export function useStartAgent () {
  /** Agents whose screen matters more than their conversation, which is still empty */
  const started = useState<string[]>('startedAgents', () => [])
  const starting = ref(false)
  const failure = ref<StartFailure | null>(null)
  const { refresh } = useAgents()

  /** Returns the key of the agent, or null when it did not start. */
  async function start (options: StartOptions): Promise<string | null> {
    if (starting.value) {return null}
    starting.value = true
    failure.value = null
    try {
      const { kind, id } = await $fetch<{ kind: AgentKind, id: string }>('/api/agents', { method: 'POST', body: options })
      const key = `${kind}:${id}`
      started.value = [...started.value, key]
      await refresh()
      return key
    } catch (error) {
      failure.value = (error as { data?: { data?: { reason?: StartFailure } } }).data?.data?.reason ?? 'failed'
      return null
    } finally {
      starting.value = false
    }
  }

  return { started, starting, failure, start }
}
