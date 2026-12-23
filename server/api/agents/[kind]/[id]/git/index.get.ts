import { gitStatus } from '../../../../../utils/git.ts'
import { handleGitRequest } from '../../../../../utils/gitRequest.ts'

export default defineEventHandler(async event => ({ status: await handleGitRequest(event, gitStatus) }))
