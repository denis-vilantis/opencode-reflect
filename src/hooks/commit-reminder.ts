/**
 * tool.execute.after hook — reminds about pending learnings after git commits.
 *
 * When the agent runs a git commit, this nudges it to mention
 * that there are pending learnings in the queue.
 */

import { queueSize } from "../storage/queue"
import { log } from "../utils/log"

export function createCommitReminderHook() {
  return async (
    input: { tool: string; sessionID: string; callID: string },
    output: { title?: string; output: string; metadata: unknown },
  ): Promise<void> => {
    try {
      const tool = input.tool.toLowerCase()
      const title = (output.title ?? "").toLowerCase()
      
      if (tool !== "bash") return
      const isCommit = title.includes("commit") || output.output.toLowerCase().includes("git commit")
      if (!isCommit) return

      const count = await queueSize()
      if (count === 0) return

      output.output += `\n\n[opencode-reflect] You have ${count} pending learning(s) in the reflect queue. Consider running /reflect to consolidate them into AGENTS.md.`
    } catch (error) {
      log.error("Commit reminder hook failed:", error)
    }
  }
}
