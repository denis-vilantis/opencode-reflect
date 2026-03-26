import { describe, test, expect, beforeEach, mock } from "bun:test"
import { createCompactionWarnHook } from "../../src/hooks/compaction-warn"

const mockQueueSize = mock(async () => 0)
const mockLogError = mock(() => {})

mock.module("../../src/utils/log", () => ({
  log: {
    error: mockLogError,
    warn: () => {},
    info: () => {},
    debug: () => {},
  },
}))

describe("createCompactionWarnHook", () => {
  let hook: ReturnType<typeof createCompactionWarnHook>
  let input: { sessionID: string }
  let output: { context: string[] }

  beforeEach(() => {
    mockQueueSize.mockClear()
    mockLogError.mockClear()

    mockQueueSize.mockImplementation(async () => 0)

    hook = createCompactionWarnHook(
      { client: { tui: { showToast: async () => {} } } as never, directory: "/test" },
      { queueSize: mockQueueSize }
    )
    input = { sessionID: "ses_test123" }
    output = { context: [] }
  })

  describe("warning injection", () => {
    test("adds warning when queue has entries", async () => {
      mockQueueSize.mockImplementation(async () => 3)

      await hook(input, output)

      expect(output.context).toHaveLength(1)
      expect(output.context[0]).toContain("3 pending learning(s)")
      expect(output.context[0]).toContain("/reflect")
    })

    test("adds warning for single entry", async () => {
      mockQueueSize.mockImplementation(async () => 1)

      await hook(input, output)

      expect(output.context).toHaveLength(1)
      expect(output.context[0]).toContain("1 pending learning(s)")
    })

    test("adds warning for large queue", async () => {
      mockQueueSize.mockImplementation(async () => 99)

      await hook(input, output)

      expect(output.context).toHaveLength(1)
      expect(output.context[0]).toContain("99 pending learning(s)")
    })

    test("warning includes opencode-reflect prefix", async () => {
      mockQueueSize.mockImplementation(async () => 1)

      await hook(input, output)

      expect(output.context[0]).toContain("[opencode-reflect]")
    })

    test("warning reminds user to run /reflect", async () => {
      mockQueueSize.mockImplementation(async () => 5)

      await hook(input, output)

      expect(output.context[0]).toContain("run /reflect")
      expect(output.context[0]).toContain("before ending the session")
    })
  })

  describe("empty queue behavior", () => {
    test("skips warning when queue is empty", async () => {
      mockQueueSize.mockImplementation(async () => 0)

      await hook(input, output)

      expect(output.context).toHaveLength(0)
      expect(mockQueueSize).toHaveBeenCalledTimes(1)
    })

    test("does not mutate context when queue is empty", async () => {
      mockQueueSize.mockImplementation(async () => 0)

      const originalContext = ["existing context"]
      output.context = [...originalContext]

      await hook(input, output)

      expect(output.context).toEqual(originalContext)
    })
  })

  describe("error handling", () => {
    test("handles queueSize() errors gracefully", async () => {
      mockQueueSize.mockImplementation(async () => {
        throw new Error("Queue read failed")
      })

      await hook(input, output)

      expect(output.context).toHaveLength(0)
      expect(mockLogError).toHaveBeenCalledTimes(1)
      expect(mockLogError).toHaveBeenCalledWith(
        "Compaction warn hook failed:",
        expect.any(Error)
      )
    })

    test("logs error with original error object", async () => {
      const testError = new Error("Test error")
      mockQueueSize.mockImplementation(async () => {
        throw testError
      })

      await hook(input, output)

      expect(mockLogError).toHaveBeenCalledWith(
        "Compaction warn hook failed:",
        testError
      )
    })

    test("does not crash when queueSize throws", async () => {
      mockQueueSize.mockImplementation(async () => {
        throw new Error("Critical failure")
      })

      await expect(hook(input, output)).resolves.toBeUndefined()
    })
  })

  describe("context mutation", () => {
    test("appends to existing context", async () => {
      mockQueueSize.mockImplementation(async () => 2)

      output.context = ["existing item 1", "existing item 2"]

      await hook(input, output)

      expect(output.context).toHaveLength(3)
      expect(output.context[0]).toBe("existing item 1")
      expect(output.context[1]).toBe("existing item 2")
      expect(output.context[2]).toContain("2 pending learning(s)")
    })

    test("does not modify input parameter", async () => {
      mockQueueSize.mockImplementation(async () => 1)

      const originalInput = { ...input }

      await hook(input, output)

      expect(input).toEqual(originalInput)
    })
  })

  describe("queueSize integration", () => {
    test("calls queueSize exactly once", async () => {
      mockQueueSize.mockImplementation(async () => 5)

      await hook(input, output)

      expect(mockQueueSize).toHaveBeenCalledTimes(1)
    })

    test("calls queueSize even when context is pre-populated", async () => {
      mockQueueSize.mockImplementation(async () => 3)

      output.context = ["pre-existing"]

      await hook(input, output)

      expect(mockQueueSize).toHaveBeenCalledTimes(1)
    })
  })
})
