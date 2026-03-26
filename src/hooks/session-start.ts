/**
 * event hook — reminds about pending learnings when a new session starts.
 *
 * Listens for session.created events and logs a reminder if the queue is non-empty.
 */

import type { ReflectContext } from "../index"
import { queueStats as _queueStats } from "../storage/queue"
import { isOnCooldown as _isOnCooldown, setCooldown as _setCooldown } from "../storage/cooldowns"
import { log } from "../utils/log"

export interface SessionStartOps {
  queueStats?: (projectPath?: string) => Promise<{
    total: number
    thisProject: number
    otherProjects: number
  }>
  isOnCooldown?: (key: string) => Promise<boolean>
  setCooldown?: (key: string, cooldownMs: number) => Promise<void>
}

export function createSessionStartHook(ctx: ReflectContext, ops: SessionStartOps = {}) {
  const queueStats = ops.queueStats ?? _queueStats
  const isOnCooldown = ops.isOnCooldown ?? _isOnCooldown
  const setCooldown = ops.setCooldown ?? _setCooldown

  return async (input: {
    event: { type: string; properties?: Record<string, unknown> }
  }): Promise<void> => {
    try {
      if (input.event.type !== "session.created") return

      const stats = await queueStats(ctx.directory)
      if (stats.thisProject === 0) return

      const cooldownKey = `session-start:${ctx.directory}`
      if (await isOnCooldown(cooldownKey)) {
        log.debug("Session start notification on cooldown, skipping")
        return
      }

      let message: string
      if (stats.otherProjects > 0) {
        message = `You have ${stats.thisProject} learning(s) for this project, ${stats.otherProjects} for others. Run /reflect to consolidate.`
      } else {
        message = `You have ${stats.thisProject} learning(s) queued for this project. Run /reflect to consolidate.`
      }

      try {
        await ctx.client.tui.showToast({
          body: {
            title: "Pending Learnings",
            message,
            variant: "info" as const,
            duration: 5000,
          },
        })
        await setCooldown(cooldownKey, 5 * 60 * 1000) // 5 minutes
      } catch (err) {
        log.debug(`Failed to show toast: ${err instanceof Error ? err.message : String(err)}`)
      }
    } catch (error) {
      log.error("Session start hook failed:", error)
    }
  }
}
