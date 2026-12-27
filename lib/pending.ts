import { cleanPending } from "./clean.ts"
import { runIdeas } from "./ideas.ts"
import { describePending } from "./describe.ts"

/** Does all the AI work waiting in someone's closet. Safe to call any time. */
export const runPending = (userId: string) =>
  Promise.all([describePending(userId), cleanPending(userId), runIdeas(userId)])
