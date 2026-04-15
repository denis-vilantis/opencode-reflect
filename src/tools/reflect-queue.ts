/**
 * reflect_queue tool — lets the agent read, count, and clear the learnings queue.
 *
 * Used by /reflect command and available for ad-hoc inspection.
 */

import { tool, type ToolDefinition } from "@opencode-ai/plugin/tool"
import type { ReflectContext } from "../index"
import { readQueue as _readQueue, clearQueue as _clearQueue, queueSize as _queueSize } from "../storage/queue"
import { formatScanResults } from "../utils/format-scan-result"
import type { QueueData } from "../storage/queue"

export interface ReflectQueueOps {
  readQueue?: (projectPath?: string) => Promise<QueueData>
  clearQueue?: (projectPath?: string) => Promise<number>
  queueSize?: (projectPath?: string) => Promise<number>
}

export function createReflectQueueTool(ctx: ReflectContext, ops: ReflectQueueOps = {}): ToolDefinition {
  const readQueue = ops.readQueue ?? _readQueue
  const clearQueue = ops.clearQueue ?? _clearQueue
  const queueSize = ops.queueSize ?? _queueSize

  return tool({
    description:
      "Manage the opencode-reflect learnings queue. Actions: 'read' returns all queued entries (each with sessionId and messageId for context lookup via session_read/session_search), 'count' returns the number of entries, 'clear' removes all entries.",
    args: {
      action: tool.schema
        .enum(["read", "count", "clear"])
        .describe("Action to perform on the queue"),
    },
    execute: async (args: { action: "read" | "count" | "clear" }) => {
      switch (args.action) {
        case "read": {
          const queue = await readQueue(ctx.directory)
          if (queue.entries.length === 0) {
            return "Queue is empty. No pending learnings."
          }
          const lines = formatScanResults(queue.entries.map(e => ({ ...e, patterns: e.matches })))
          return `${queue.entries.length} pending learning(s):\n\n${lines.join("\n\n")}`
        }
        case "count": {
          const count = await queueSize(ctx.directory)
          return `${count} pending learning(s) in queue.`
        }
        case "clear": {
          const cleared = await clearQueue(ctx.directory)
          return `Cleared ${cleared} learning(s) from queue.`
        }
      }
    },
  })
}
