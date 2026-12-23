import type { H3Event } from 'h3'
import { findAgent } from './agents/index.ts'
import { GitError } from './git.ts'

/** Handles a request about the repository of an agent, whose directory comes from the agent itself. */
export async function handleGitRequest<T> (event: H3Event, run: (cwd: string) => Promise<T>): Promise<T> {
  const agent = await findAgent(getRouterParam(event, 'kind') ?? '', getRouterParam(event, 'id') ?? '')
  if (!agent) {throw createError({ statusCode: 404, statusMessage: 'Agent is not running' })}
  try {
    return await run(agent.cwd)
  } catch (error) {
    if (!(error instanceof GitError)) {throw error}
    throw createError({
      statusCode: error.failure.reason === 'invalid' ? 400 : 409,
      statusMessage: 'Git failed',
      data: error.failure,
    })
  }
}
