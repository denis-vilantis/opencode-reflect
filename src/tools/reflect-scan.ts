/**
 * reflect_scan tool — scans session history for corrections the capture hook may have missed.
 *
 * Uses the SDK client to fetch messages, filters for user messages,
 * runs pattern detection, and returns structured results.
 */

import { tool, type ToolDefinition } from "@opencode-ai/plugin/tool"
import type { ReflectContext } from "../index"
import { log } from "../utils/log"
import { SessionDiscovery, parseDateRange } from "../parsing/session-discovery"
import { BatchParser } from "../parsing/batch-parser"
import { formatScanResults } from "../utils/format-scan-result"
import { getErrorMessage } from "../utils/error"
import { shouldIncludeMessage, detectPatterns } from "../detection/patterns"

const SCAN_LIMITS = {
  DEFAULT: 5,
  MAX: 20,
  PROGRESS_INTERVAL: 10,
} as const

const TOOL_ERROR_CONFIDENCE = 0.75

interface ScanResult {
  sessionId: string
  messageId: string
  timestamp: number
  text: string
  patterns: Array<{
    type: string
    pattern: string
    confidence: number
  }>
}

interface TextPart {
  type: "text"
  text: string
}

function isTextPart(part: unknown): part is TextPart {
  if (!part || typeof part !== "object") return false
  const p = part as Record<string, unknown>
  return p.type === "text" && "text" in p && typeof p.text === "string"
}

function extractToolErrors(
  msg: { info?: { id?: string; time?: { created?: number } }; parts?: unknown[] },
  sessionId: string
): ScanResult[] {
  const results: ScanResult[] = []
  
  for (const part of msg.parts ?? []) {
    if (!part || typeof part !== "object") continue
    const p = part as Record<string, unknown>
    if (p.type !== "tool") continue
    
    const toolPart = part as Record<string, unknown>
    if (!toolPart.state || typeof toolPart.state !== "object") continue
    
    const state = toolPart.state as Record<string, unknown>
    if (typeof state.status !== "string" || state.status !== "error") continue
    
    const toolName = typeof toolPart.tool === "string" ? toolPart.tool : "unknown"
    const errorMsg = typeof state.error === "string" ? state.error : ""
    const text = `Tool ${toolName} failed: ${errorMsg}`
    
    results.push({
      sessionId,
      messageId: msg.info?.id ?? "",
      timestamp: msg.info?.time?.created ?? Date.now(),
      text,
      patterns: [{ type: "correction", pattern: "tool error", confidence: TOOL_ERROR_CONFIDENCE }],
    })
  }
  
  return results
}

async function scanWithFileDiscovery(historyDays: number): Promise<string> {
  const discovery = new SessionDiscovery()
  const parser = new BatchParser()

  const dateRange = parseDateRange({ scanHistory: historyDays })
  const sessions = await discovery.find({ since: dateRange.since, until: dateRange.until })

  if (sessions.length === 0) {
    return `No sessions found in the last ${historyDays} days.`
  }

  const entries = await parser.parse(sessions, {
    onProgress: (current, total) => {
      if (current % SCAN_LIMITS.PROGRESS_INTERVAL === 0 || current === total) {
        log.debug(`Scanning sessions: ${current}/${total}`)
      }
    },
  })

  const results: ScanResult[] = []
  for (const entry of entries) {
    results.push({
      sessionId: entry.sessionId,
      messageId: entry.id,
      timestamp: entry.timestamp,
      text: entry.text,
      patterns: entry.matches.map(m => ({
        type: m.type,
        pattern: m.pattern,
        confidence: m.confidence,
      })),
    })
  }

  if (results.length === 0) {
    return `No corrections or learnings found in ${sessions.length} sessions from the last ${historyDays} days.`
  }

  const lines = formatScanResults(results)

  return `Found ${results.length} potential learning(s) across ${sessions.length} session(s) from the last ${historyDays} days:\n\n${lines.join("\n\n")}`
}

async function scanWithSDKAPI(
  ctx: ReflectContext,
  args: { session_id?: string; limit?: number; includeToolRejections?: boolean },
  toolContext: { sessionID: string }
): Promise<string> {
  const results: ScanResult[] = []

  let sessionIds: string[]

  if (args.session_id) {
    sessionIds = [args.session_id]
  } else {
    const currentSessionId = toolContext.sessionID
    const maxSessions = Math.min(Math.max(args.limit ?? SCAN_LIMITS.DEFAULT, 1), SCAN_LIMITS.MAX)
    const sessions = await ctx.client.session.list({
      query: { directory: ctx.directory },
    })
    const recentSessionIds = (sessions.data ?? [])
      .filter((s): s is typeof s & { id: string } => typeof s?.id === "string")
      .map((s) => s.id)
      .filter(id => id !== currentSessionId)
      .slice(0, maxSessions - 1)
    
    sessionIds = [currentSessionId, ...recentSessionIds]
  }

  for (const sessionId of sessionIds) {
    try {
      const messages = await ctx.client.session.messages({
        path: { id: sessionId },
        query: { directory: ctx.directory },
      })

      for (const msg of messages.data ?? []) {
        if (msg.info?.role === "user") {
          const textParts = ((msg.parts ?? []) as unknown[])
            .filter(isTextPart)
            .map((p) => p.text)

          const fullText = textParts.join("\n").trim()
          if (!fullText || !shouldIncludeMessage(fullText)) continue

          const matches = detectPatterns(fullText)
          if (matches.length === 0) continue

          results.push({
            sessionId,
            messageId: msg.info?.id ?? "",
            timestamp: msg.info?.time?.created ?? Date.now(),
            text: fullText,
            patterns: matches.map((m) => ({
              type: m.type,
              pattern: m.pattern,
              confidence: m.confidence,
            })),
          })
        }

        if (args.includeToolRejections) {
          results.push(...extractToolErrors(msg, sessionId))
        }
      }
    } catch (err) {
      log.warn(`Failed to scan session ${sessionId}: ${getErrorMessage(err)}`)
      continue
    }
  }

  if (results.length === 0) {
    return "No corrections or learnings found in scanned sessions."
  }

  const lines = formatScanResults(results)

  return `Found ${results.length} potential learning(s) across ${sessionIds.length} session(s):\n\n${lines.join("\n\n")}`
}

export function createReflectScanTool(ctx: ReflectContext): ToolDefinition {
  return tool({
    description:
      "Scan recent session history for user corrections and learnings that the capture hook may have missed. Returns structured results with pattern matches. Each result includes sessionId and messageId — use session_read(session_id) or session_search(session_id, query) to fetch context around ambiguous entries. Use during /reflect for thorough session analysis.",
    args: {
      session_id: tool.schema
        .string()
        .optional()
        .describe("Specific session ID to scan. If omitted, scans the current session and recent sessions."),
      limit: tool.schema
        .number()
        .optional()
        .describe(`Maximum number of sessions to scan (default: ${SCAN_LIMITS.DEFAULT}, max: ${SCAN_LIMITS.MAX})`),
      historyDays: tool.schema
        .number()
        .optional()
        .describe("Scan last N days of sessions using file-based discovery (faster, with caching). When provided, uses session files instead of SDK API."),
      includeToolRejections: tool.schema
        .boolean()
        .optional()
        .describe("Include tool executions that were rejected or had errors (default: false). Only applies when historyDays is NOT set (SDK path only)."),
    },
    execute: async (args: { session_id?: string; limit?: number; historyDays?: number; includeToolRejections?: boolean }, toolContext) => {
      try {
        if (args.historyDays && args.historyDays > 0) {
          if (args.session_id) {
            return "Note: session_id is ignored when historyDays is set. Omit historyDays to scan a specific session via the SDK path."
          }
          if (args.includeToolRejections) {
            return "Note: includeToolRejections is not supported with historyDays (file-based scan). Omit historyDays to enable tool rejection scanning via the SDK path."
          }
          return await scanWithFileDiscovery(args.historyDays)
        }

        return await scanWithSDKAPI(ctx, args, toolContext)
      } catch (e) {
        return `Error scanning sessions: ${getErrorMessage(e)}`
      }
    },
  })
}
