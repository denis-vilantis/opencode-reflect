import { describe, test, expect, beforeEach, mock } from "bun:test"
import { createReflectQueueTool } from "../../src/tools/reflect-queue"
import type { ReflectContext } from "../../src/index"
import type { QueueData } from "../../src/storage/queue"

const mockReadQueue = mock(async (): Promise<QueueData> => ({ version: 1 as const, entries: [] }))
const mockClearQueue = mock(async (): Promise<number> => 0)
const mockQueueSize = mock(async (): Promise<number> => 0)

describe("createReflectQueueTool", () => {
  const PROJECT_DIR = "/home/user/my-project"
  const mockContext: ReflectContext = {
    client: {} as ReflectContext["client"],
    directory: PROJECT_DIR,
  }

  let tool: ReturnType<typeof createReflectQueueTool>

  beforeEach(() => {
    mockReadQueue.mockClear()
    mockClearQueue.mockClear()
    mockQueueSize.mockClear()

    mockReadQueue.mockImplementation(async () => ({ version: 1 as const, entries: [] }))
    mockClearQueue.mockImplementation(async () => 0)
    mockQueueSize.mockImplementation(async () => 0)

    tool = createReflectQueueTool(mockContext, {
      readQueue: mockReadQueue,
      clearQueue: mockClearQueue,
      queueSize: mockQueueSize,
    })
  })

  describe("action: read", () => {
    test("returns empty message when queue is empty", async () => {
      const result = await tool.execute({ action: "read" })
      expect(result).toBe("Queue is empty. No pending learnings.")
      expect(mockReadQueue).toHaveBeenCalledTimes(1)
    })

    test("returns pending count when entries exist", async () => {
      mockReadQueue.mockImplementation(async () => ({
        version: 1 as const,
        entries: [
          { id: "1", timestamp: 1000000000000, sessionId: "ses_123", projectPath: "/test", sentiment: "correction" as const, matches: [{ type: "explicit", pattern: "test", confidence: 0.9 }], text: "User correction" },
          { id: "2", timestamp: 1000000001000, sessionId: "ses_124", projectPath: "/test", sentiment: "positive" as const, matches: [{ type: "positive", pattern: "great", confidence: 0.8 }], text: "Positive feedback" },
        ],
      }))

      const result = await tool.execute({ action: "read" })
      expect(result).toContain("2 pending learning(s):")
      expect(mockReadQueue).toHaveBeenCalledTimes(1)
    })

    test("result includes entry text when entries exist", async () => {
      mockReadQueue.mockImplementation(async () => ({
        version: 1 as const,
        entries: [{ id: "1", timestamp: 1000000000000, sessionId: "ses_123", projectPath: "/test", sentiment: "correction" as const, matches: [{ type: "explicit", pattern: "test", confidence: 0.9 }], text: "User correction text" }],
      }))

      const result = await tool.execute({ action: "read" })
      expect(result).toContain("User correction text")
    })

    test("formats patterns from matches", async () => {
      mockReadQueue.mockImplementation(async () => ({
        version: 1 as const,
        entries: [{ id: "1", timestamp: 1000000000000, sessionId: "ses_123", projectPath: "/test", sentiment: "correction" as const, matches: [{ type: "explicit", pattern: "test-pattern", confidence: 0.9 }], text: "Test message" }],
      }))

      const result = await tool.execute({ action: "read" })
      expect(result).toContain("test-pattern")
    })

    test("handles single entry correctly", async () => {
      mockReadQueue.mockImplementation(async () => ({
        version: 1 as const,
        entries: [{ id: "1", timestamp: 1000000000000, sessionId: "ses_123", projectPath: "/test", sentiment: "correction" as const, matches: [{ type: "explicit", pattern: "test", confidence: 0.9 }], text: "Single entry text" }],
      }))

      const result = await tool.execute({ action: "read" })
      expect(result).toContain("1 pending learning(s):")
      expect(result).toContain("Single entry text")
    })
  })

  describe("action: count", () => {
    test("returns zero when queue is empty", async () => {
      const result = await tool.execute({ action: "count" })
      expect(result).toBe("0 pending learning(s) in queue.")
      expect(mockQueueSize).toHaveBeenCalledTimes(1)
    })

    test("returns correct count for single entry", async () => {
      mockQueueSize.mockImplementation(async () => 1)
      const result = await tool.execute({ action: "count" })
      expect(result).toBe("1 pending learning(s) in queue.")
    })

    test("returns correct count for multiple entries", async () => {
      mockQueueSize.mockImplementation(async () => 5)
      const result = await tool.execute({ action: "count" })
      expect(result).toBe("5 pending learning(s) in queue.")
    })

    test("returns correct count for large queue", async () => {
      mockQueueSize.mockImplementation(async () => 999)
      const result = await tool.execute({ action: "count" })
      expect(result).toBe("999 pending learning(s) in queue.")
    })
  })

  describe("action: clear", () => {
    test("returns zero when clearing empty queue", async () => {
      const result = await tool.execute({ action: "clear" })
      expect(result).toBe("Cleared 0 learning(s) from queue.")
      expect(mockClearQueue).toHaveBeenCalledTimes(1)
    })

    test("returns correct count when clearing queue with entries", async () => {
      mockClearQueue.mockImplementation(async () => 3)
      const result = await tool.execute({ action: "clear" })
      expect(result).toBe("Cleared 3 learning(s) from queue.")
    })

    test("returns correct count for single entry", async () => {
      mockClearQueue.mockImplementation(async () => 1)
      const result = await tool.execute({ action: "clear" })
      expect(result).toBe("Cleared 1 learning(s) from queue.")
    })

    test("returns correct count for large queue", async () => {
      mockClearQueue.mockImplementation(async () => 100)
      const result = await tool.execute({ action: "clear" })
      expect(result).toBe("Cleared 100 learning(s) from queue.")
    })
  })

  describe("tool properties", () => {
    test("has correct description", () => {
      expect(tool.description).toContain("learnings queue")
      expect(tool.description).toContain("read")
      expect(tool.description).toContain("count")
      expect(tool.description).toContain("clear")
    })

    test("has action argument defined", () => {
      expect(tool.args).toBeDefined()
      expect(tool.args.action).toBeDefined()
    })
  })

  describe("project-scoped filtering", () => {
    test("read passes ctx.directory to readQueue", async () => {
      await tool.execute({ action: "read" })
      expect(mockReadQueue).toHaveBeenCalledWith(PROJECT_DIR)
    })

    test("count passes ctx.directory to queueSize", async () => {
      await tool.execute({ action: "count" })
      expect(mockQueueSize).toHaveBeenCalledWith(PROJECT_DIR)
    })

    test("clear passes ctx.directory to clearQueue", async () => {
      await tool.execute({ action: "clear" })
      expect(mockClearQueue).toHaveBeenCalledWith(PROJECT_DIR)
    })

    test("read returns only project entries when queue has multiple projects", async () => {
      mockReadQueue.mockImplementation(async (_projectPath?: string) => ({
        version: 1 as const,
        entries: [
          { id: "1", timestamp: 1000000000000, sessionId: "ses_1", projectPath: PROJECT_DIR, sentiment: "correction" as const, matches: [{ type: "explicit", pattern: "test", confidence: 0.9 }], text: "project-a learning" },
        ],
      }))

      const result = await tool.execute({ action: "read" })
      expect(result).toContain("project-a learning")
      expect(result).not.toContain("project-b learning")
    })

    test("clear message reflects count returned by projectPath-scoped clearQueue", async () => {
      // Simulate: 5 total entries but only 2 belong to this project
      mockClearQueue.mockImplementation(async (_projectPath?: string) => 2)

      const result = await tool.execute({ action: "clear" })
      expect(result).toBe("Cleared 2 learning(s) from queue.")
    })
  })
})
