/**
 * experimental.session.compacting hook — warns if queue is non-empty during compaction.
 *
 * When a session is being compacted, inject a note into the compaction context
 * so the agent remembers there are pending learnings.
 */

import type { ReflectContext } from "../index"
import { queueSize as _queueSize } from "../storage/queue"
import { log } from "../utils/log"

export interface CompactionWarnOps {
  queueSize?: (projectPath?: string) => Promise<number>
}

export function createCompactionWarnHook(ctx: ReflectContext, ops: CompactionWarnOps = {}) {
  const queueSize = ops.queueSize ?? _queueSize

  return async (
    _input: { sessionID: string },
    output: { context: string[] },
  ): Promise<void> => {
    try {
      const count = await queueSize(ctx.directory)
      if (count === 0) return

      output.context.push(
        `[opencode-reflect] There are ${count} pending learning(s) in the reflect queue for this project. Remind the user to run /reflect before ending the session.`,
      )
    } catch (error) {
      log.error("Compaction warn hook failed:", error)
    }
  }
}
