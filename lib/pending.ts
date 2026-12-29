import { cleanPending } from "./clean.ts"
import { runIdeas } from "./ideas.ts"
import { describePending } from "./describe.ts"
import { learnPending } from "./inspiration.ts"
import { dressPending } from "./mannequin.ts"
import { judgePending } from "./tryouts.ts"

/** Does all the AI work waiting in someone's closet. Safe to call any time. */
export const runPending = (userId: string) =>
  Promise.all([
    // What something is has to be known before it can be tried on.
    describePending(userId).then(() => judgePending(userId)),
    cleanPending(userId),
    runIdeas(userId),
    dressPending(userId),
    learnPending(userId),
  ])
