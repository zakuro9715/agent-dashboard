import type { InjectionKey } from 'vue'

type Agents = ReturnType<typeof usePolling<AgentListResponse>>

const KEY: InjectionKey<Agents> = Symbol('agents')

/** Starts polling the running agents, and shares them with the components below. */
export function provideAgents (): Agents {
  const agents = usePolling(() => $fetch<AgentListResponse>('/api/agents'))
  provide(KEY, agents)
  return agents
}

export function useAgents (): Agents {
  const agents = inject(KEY)
  if (!agents) {
    throw new Error('provideAgents() must be called in a parent component')
  }
  return agents
}
