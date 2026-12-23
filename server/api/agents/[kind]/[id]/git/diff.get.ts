import { gitDiff } from '../../../../../utils/git.ts'
import { handleGitRequest } from '../../../../../utils/gitRequest.ts'

export default defineEventHandler(event => handleGitRequest(event, cwd => gitDiff(cwd, getQuery(event).path)))
