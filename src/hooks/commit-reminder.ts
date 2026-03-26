/**
 * tool.execute.after hook — reminds about pending learnings after git commits.
 *
 * When the agent runs a git commit, this nudges it to mention
 * that there are pending learnings in the queue.
 */

import type { ReflectContext } from "../index"
import { queueSize } from "../storage/queue"
import { log } from "../utils/log"
import { getGitStatus, type GitStatus } from "../utils/git"

interface CommitReminderOps {
  queueSize?: (projectPath?: string) => Promise<number>
  getGitStatus?: (cwd: string) => Promise<GitStatus>
}

export function createCommitReminderHook(ctx: ReflectContext, ops: CommitReminderOps = {}) {
  return async (
    input: { tool: string; sessionID: string; callID: string },
    output: { title?: string; output: string; metadata: unknown },
  ): Promise<void> => {
    try {
      const _queueSize = ops.queueSize ?? queueSize
      const _getGitStatus = ops.getGitStatus ?? getGitStatus

      const tool = input.tool.toLowerCase()
      const title = (output.title ?? "").toLowerCase()

      if (tool !== "bash") return
      const isCommit = title.includes("commit") || output.output.toLowerCase().includes("git commit")
      if (!isCommit) return

      const gitStatus = await _getGitStatus(ctx.directory)
      if (gitStatus.isDirty) {
        log.debug("Repo has uncommitted changes, skipping commit reminder")
        return
      }

      const count = await _queueSize(ctx.directory)
      if (count === 0) return

      output.output += `\n\n[opencode-reflect] You have ${count} learning(s) queued for this project. Consider running /reflect to consolidate them into AGENTS.md.`
    } catch (error) {
      log.error("Commit reminder hook failed:", error)
    }
  }
}
