/** Whether the agent list drawer is open. It starts closed because the server may not know the screen width. */
export const useAgentListOpen = () => useState('agentListOpen', () => false)
