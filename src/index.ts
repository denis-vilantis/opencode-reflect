import type { Plugin } from "@opencode-ai/plugin"
import type { OpencodeClient } from "@opencode-ai/sdk"
import { createCaptureHook } from "./hooks/capture"
import { createCommitReminderHook } from "./hooks/commit-reminder"
import { createCompactionWarnHook } from "./hooks/compaction-warn"
import { createSessionStartHook } from "./hooks/session-start"
import { createReflectQueueTool } from "./tools/reflect-queue"
import { createReflectScanTool } from "./tools/reflect-scan"

export interface ReflectContext {
  client: OpencodeClient
  directory: string
}

const plugin: Plugin = async (input) => {
  const ctx: ReflectContext = {
    client: input.client,
    directory: input.directory,
  }

  return {
    "chat.message": createCaptureHook(ctx.directory),
    "tool.execute.after": createCommitReminderHook(ctx),
    "experimental.session.compacting": createCompactionWarnHook(ctx),
    event: createSessionStartHook(ctx),
    tool: {
      reflect_queue: createReflectQueueTool(ctx),
      reflect_scan: createReflectScanTool(ctx),
    },
  }
}

export default plugin
