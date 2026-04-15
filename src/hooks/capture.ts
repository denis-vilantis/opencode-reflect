/**
 * chat.message hook — captures user corrections/learnings into the queue.
 *
 * Fires on every user message. Runs regex pattern detection.
 * If patterns match, appends to the queue for later /reflect processing.
 */

import { shouldIncludeMessage, detectPatterns } from "../detection/patterns"
import { appendToQueue } from "../storage/queue"
import { isAlreadyInAGENTS } from "../utils/file-dedup"
import { log } from "../utils/log"

export function createCaptureHook(projectDirectory: string) {
  return async (
    input: {
      sessionID: string
      agent?: string
      model?: { providerID: string; modelID: string }
      messageID?: string
    },
    output: {
      message: Record<string, unknown>
      parts: Array<{ type: string; text?: string; [key: string]: unknown }>
    },
  ): Promise<void> => {
    try {
      const textParts = output.parts
        .filter((p) => p.type === "text" && p.text)
        .map((p) => p.text as string)

      const fullText = textParts.join("\n").trim()
      if (!fullText) return

      if (!shouldIncludeMessage(fullText)) return

      const matches = detectPatterns(fullText)
      if (matches.length === 0) return

      const alreadyDocumented = await isAlreadyInAGENTS(fullText, projectDirectory)
      if (alreadyDocumented) return
      await appendToQueue(input.sessionID, projectDirectory, fullText, matches, input.messageID)
    } catch (error) {
      log.error("Capture hook failed:", error)
    }
  }
}
