import type { AgentKind } from './agent.ts'

export interface UsageLimit {
  /** Models that share the limit, when it does not cover all of them */
  group?: string
  windowMinutes: number
  usedPercent: number
  /** Epoch milliseconds */
  resetsAt?: number
}

export interface AgentUsage {
  kind: AgentKind
  limits: UsageLimit[]
  /** When the limits were read, in epoch milliseconds */
  updatedAt: number
}
