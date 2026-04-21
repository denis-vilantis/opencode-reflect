/**
 * Queue management for captured learnings.
 * Stores candidates as a JSON file until /reflect processes them.
 */

import { readFile, writeFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { generateId } from "../utils/id-gen"
import { getErrorMessage } from "../utils/error"
import { log } from "../utils/log"
import { DEFAULT_PATHS } from "../config/paths"
import type { PatternMatch } from "../detection/patterns"

const locks = new Map<string, Promise<void>>()

export interface QueuePattern {
  type: string
  pattern: string
  confidence: number
  strength?: string
  text?: string
}

export interface QueueEntry {
  id: string
  timestamp: number
  sessionId: string
  messageId?: string
  projectPath: string
  sentiment: "correction" | "positive" | "frustration"
  matches: QueuePattern[]
  text: string
}

export interface QueueData {
  version: 1
  entries: QueueEntry[]
}

let _queueFileOverride: string | undefined

export function setQueueFile(path: string | undefined): void {
  _queueFileOverride = path
}

function resolveQueuePath(): string {
  return _queueFileOverride ?? process.env.OPENCODE_REFLECT_QUEUE_PATH ?? DEFAULT_PATHS.QUEUE_FILE
}

function getQueueDir(): string {
  return join(resolveQueuePath(), "..")
}

function getQueueFile(): string {
  return resolveQueuePath()
}

function emptyQueue(): QueueData {
  return { version: 1, entries: [] }
}

export async function readQueue(projectPath?: string): Promise<QueueData> {
  try {
    const raw = await readFile(getQueueFile(), "utf-8")
    const parsed: unknown = JSON.parse(raw)
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed) ||
      !Array.isArray((parsed as Record<string, unknown>).entries)
    ) {
      log.warn("Queue file has unexpected structure, resetting")
      return emptyQueue()
    }
    const data = parsed as QueueData
    if (projectPath === undefined) return data
    return {
      ...data,
      entries: data.entries.filter(
        (e) => e.projectPath === projectPath || e.projectPath === "",
      ),
    }
  } catch (err) {
    const code = err instanceof Error && 'code' in err ? (err as NodeJS.ErrnoException).code : undefined
    if (code !== "ENOENT") {
      log.warn(`Failed to read queue: ${getErrorMessage(err)}`)
    }
    return emptyQueue()
  }
}

export async function writeQueue(data: QueueData): Promise<void> {
  const dir = getQueueDir()
  await mkdir(dir, { recursive: true })
  await writeFile(getQueueFile(), JSON.stringify(data, null, 2), "utf-8")
}

async function withLock<T>(file: string, fn: () => Promise<T>): Promise<T> {
  const existing = locks.get(file)
  
  const operation = (async () => {
    if (existing) await existing
    return await fn()
  })()
  
  const voidOp = operation.then(() => {}, () => {})
  locks.set(file, voidOp)
  
  try {
    return await operation
  } finally {
    if (locks.get(file) === voidOp) {
      locks.delete(file)
    }
  }
}

export async function appendToQueue(
  sessionId: string,
  projectPath: string,
  text: string,
  matches: PatternMatch[],
  messageId?: string,
): Promise<QueueEntry> {
  return withLock(getQueueFile(), async () => {
    const queue = await readQueue() // no filter — need full queue to append
    
    const hasFrustration = matches.some(m => m.type === "frustration")
    const hasPositive = matches.some(m => m.type === "positive")
    const sentiment: "correction" | "positive" | "frustration" = hasFrustration ? "frustration" : hasPositive ? "positive" : "correction"
    
    const queuePatterns: QueuePattern[] = matches.map(m => ({
      type: m.type,
      pattern: m.pattern,
      confidence: m.confidence,
      strength: m.strength,
      text: m.text,
    }))
    
    const entry: QueueEntry = {
      id: generateId(),
      timestamp: Date.now(),
      sessionId,
      ...(messageId ? { messageId } : {}),
      projectPath,
      sentiment,
      matches: queuePatterns,
      text,
    }
    queue.entries.push(entry)
    await writeQueue(queue)
    return entry
  })
}

export async function clearQueue(projectPath?: string): Promise<number> {
  return withLock(getQueueFile(), async () => {
    const queue = await readQueue()
    if (projectPath === undefined) {
      const count = queue.entries.length
      await writeQueue(emptyQueue())
      return count
    }
    const before = queue.entries.length
    const remaining = queue.entries.filter((e) => e.projectPath !== projectPath)
    await writeQueue({ ...queue, entries: remaining })
    return before - remaining.length
  })
}

export async function queueSize(projectPath?: string): Promise<number> {
  const queue = await readQueue()
  if (projectPath === undefined) return queue.entries.length
  return queue.entries.filter(
    (e) => e.projectPath === projectPath || e.projectPath === "",
  ).length
}

export async function queueStats(projectPath?: string): Promise<{
  total: number
  thisProject: number
  otherProjects: number
}> {
  const queue = await readQueue()

  if (projectPath === undefined) {
    return {
      total: queue.entries.length,
      thisProject: queue.entries.length,
      otherProjects: 0
    }
  }

  const thisProject = queue.entries.filter(
    (e) => e.projectPath === projectPath || e.projectPath === ""
  ).length

  return {
    total: queue.entries.length,
    thisProject,
    otherProjects: queue.entries.length - thisProject
  }
}
