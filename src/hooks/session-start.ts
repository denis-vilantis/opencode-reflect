/**
 * event hook — reminds about pending learnings when a new session starts.
 *
 * Listens for session.created events and logs a reminder if the queue is non-empty.
 */

import type { ReflectContext } from "../index"
import { queueSize as _queueSize } from "../storage/queue"
import { log } from "../utils/log"

export interface SessionStartOps {
  queueSize?: () => Promise<number>
}

export function createSessionStartHook(ctx: ReflectContext, ops: SessionStartOps = {}) {
  const queueSize = ops.queueSize ?? _queueSize

  return async (input: {
    event: { type: string; properties?: Record<string, unknown> }
  }): Promise<void> => {
    try {
      if (input.event.type !== "session.created") return

      const count = await queueSize()
      if (count === 0) return

      try {
        await ctx.client.tui.showToast({
          body: {
            title: "Pending Learnings",
            message: `You have ${count} learning(s) queued. Run /reflect to consolidate.`,
            variant: "info" as const,
            duration: 5000,
          },
        })
      } catch (err) {
        log.debug(`Failed to show toast: ${err instanceof Error ? err.message : String(err)}`)
      }
    } catch (error) {
      log.error("Session start hook failed:", error)
    }
  }
}
