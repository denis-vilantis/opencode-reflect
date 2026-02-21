import { describe, test, expect, beforeEach, mock } from "bun:test"
import { createSessionStartHook } from "../../src/hooks/session-start"
import type { ReflectContext } from "../../src/index"

const mockQueueSize = mock(async () => 0)
const mockShowToast = mock(async () => {})
const mockLogError = mock(() => {})
const mockLogDebug = mock(() => {})

mock.module("../../src/utils/log", () => ({
  log: {
    error: mockLogError,
    debug: mockLogDebug,
    warn: () => {},
    info: () => {},
  },
}))

describe("createSessionStartHook", () => {
  let mockContext: ReflectContext
  let hook: ReturnType<typeof createSessionStartHook>

  beforeEach(() => {
    mockQueueSize.mockClear()
    mockShowToast.mockClear()
    mockLogError.mockClear()
    mockLogDebug.mockClear()

    mockQueueSize.mockImplementation(async () => 0)
    mockShowToast.mockImplementation(async () => {})

    mockContext = {
      client: {
        tui: {
          showToast: mockShowToast,
        },
      } as unknown as ReflectContext["client"],
      directory: "/test",
    }

    hook = createSessionStartHook(mockContext, { queueSize: mockQueueSize })
  })

  describe("event filtering", () => {
    test("processes session.created events", async () => {
      mockQueueSize.mockImplementation(async () => 1)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockQueueSize).toHaveBeenCalledTimes(1)
    })

    test("ignores non-session.created events", async () => {
      await hook({
        event: { type: "session.ended" },
      })

      expect(mockQueueSize).not.toHaveBeenCalled()
      expect(mockShowToast).not.toHaveBeenCalled()
    })

    test("ignores session.updated events", async () => {
      await hook({
        event: { type: "session.updated" },
      })

      expect(mockQueueSize).not.toHaveBeenCalled()
    })

    test("ignores message events", async () => {
      await hook({
        event: { type: "message.created" },
      })

      expect(mockQueueSize).not.toHaveBeenCalled()
    })
  })

  describe("toast display", () => {
    test("shows toast when queue has entries", async () => {
      mockQueueSize.mockImplementation(async () => 3)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).toHaveBeenCalledTimes(1)
      expect(mockShowToast).toHaveBeenCalledWith({
        body: {
          title: "Pending Learnings",
          message: "You have 3 learning(s) queued. Run /reflect to consolidate.",
          variant: "info",
          duration: 5000,
        },
      })
    })

    test("shows toast for single entry", async () => {
      mockQueueSize.mockImplementation(async () => 1)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).toHaveBeenCalled()
      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.message).toContain("1 learning(s)")
    })

    test("shows toast for large queue", async () => {
      mockQueueSize.mockImplementation(async () => 99)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).toHaveBeenCalled()
      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.message).toContain("99 learning(s)")
    })

    test("toast has info variant", async () => {
      mockQueueSize.mockImplementation(async () => 5)

      await hook({
        event: { type: "session.created" },
      })

      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.variant).toBe("info")
    })

    test("toast has 5 second duration", async () => {
      mockQueueSize.mockImplementation(async () => 5)

      await hook({
        event: { type: "session.created" },
      })

      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.duration).toBe(5000)
    })

    test("toast title is 'Pending Learnings'", async () => {
      mockQueueSize.mockImplementation(async () => 2)

      await hook({
        event: { type: "session.created" },
      })

      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.title).toBe("Pending Learnings")
    })

    test("toast message mentions /reflect command", async () => {
      mockQueueSize.mockImplementation(async () => 3)

      await hook({
        event: { type: "session.created" },
      })

      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.message).toContain("/reflect")
      expect(call.body.message).toContain("consolidate")
    })
  })

  describe("empty queue behavior", () => {
    test("skips toast when queue is empty", async () => {
      mockQueueSize.mockImplementation(async () => 0)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).not.toHaveBeenCalled()
    })

    test("calls queueSize even when queue is empty", async () => {
      mockQueueSize.mockImplementation(async () => 0)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockQueueSize).toHaveBeenCalledTimes(1)
    })
  })

  describe("error handling", () => {
    test("handles queueSize() errors gracefully", async () => {
      mockQueueSize.mockImplementation(async () => {
        throw new Error("Queue read failed")
      })

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).not.toHaveBeenCalled()
      expect(mockLogError).toHaveBeenCalledTimes(1)
      expect(mockLogError).toHaveBeenCalledWith(
        "Session start hook failed:",
        expect.any(Error)
      )
    })

    test("handles showToast() errors gracefully", async () => {
      mockQueueSize.mockImplementation(async () => 3)
      mockShowToast.mockImplementation(async () => {
        throw new Error("Toast display failed")
      })

      await hook({
        event: { type: "session.created" },
      })

      expect(mockLogDebug).toHaveBeenCalledTimes(1)
      expect(mockLogDebug).toHaveBeenCalledWith(
        "Failed to show toast: Toast display failed"
      )
      expect(mockLogError).not.toHaveBeenCalled()
    })

    test("handles toast errors with non-Error objects", async () => {
      mockQueueSize.mockImplementation(async () => 2)
      mockShowToast.mockImplementation(async () => {
        throw "String error"
      })

      await hook({
        event: { type: "session.created" },
      })

      expect(mockLogDebug).toHaveBeenCalledWith(
        "Failed to show toast: String error"
      )
    })

    test("does not crash when toast fails", async () => {
      mockQueueSize.mockImplementation(async () => 5)
      mockShowToast.mockImplementation(async () => {
        throw new Error("Critical toast failure")
      })

      await expect(hook({
        event: { type: "session.created" },
      })).resolves.toBeUndefined()
    })

    test("logs outer errors with error level", async () => {
      mockQueueSize.mockImplementation(async () => {
        throw new Error("Outer error")
      })

      await hook({
        event: { type: "session.created" },
      })

      expect(mockLogError).toHaveBeenCalledWith(
        "Session start hook failed:",
        expect.any(Error)
      )
    })

    test("logs toast errors with debug level", async () => {
      mockQueueSize.mockImplementation(async () => 1)
      mockShowToast.mockImplementation(async () => {
        throw new Error("Toast error")
      })

      await hook({
        event: { type: "session.created" },
      })

      expect(mockLogDebug).toHaveBeenCalled()
      expect(mockLogError).not.toHaveBeenCalled()
    })
  })

  describe("queueSize integration", () => {
    test("calls queueSize for session.created events", async () => {
      mockQueueSize.mockImplementation(async () => 2)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockQueueSize).toHaveBeenCalledTimes(1)
    })

    test("does not call queueSize for other events", async () => {
      await hook({
        event: { type: "session.ended" },
      })

      expect(mockQueueSize).not.toHaveBeenCalled()
    })
  })

  describe("event properties", () => {
    test("handles events with properties", async () => {
      mockQueueSize.mockImplementation(async () => 1)

      await hook({
        event: {
          type: "session.created",
          properties: { foo: "bar", baz: 123 },
        },
      })

      expect(mockShowToast).toHaveBeenCalled()
    })

    test("handles events without properties", async () => {
      mockQueueSize.mockImplementation(async () => 1)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).toHaveBeenCalled()
    })
  })
})
