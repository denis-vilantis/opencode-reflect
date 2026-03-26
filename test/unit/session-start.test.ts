import { describe, test, expect, beforeEach, mock } from "bun:test"
import { createSessionStartHook } from "../../src/hooks/session-start"
import type { ReflectContext } from "../../src/index"

const mockQueueStats = mock(async () => ({ total: 0, thisProject: 0, otherProjects: 0 }))
const mockIsOnCooldown = mock(async () => false)
const mockSetCooldown = mock(async () => {})
const mockShowToast = mock(async () => {})
const mockLogError = mock(() => {})
const mockLogDebug = mock(() => {})

mock.module("../../src/storage/cooldowns", () => ({
  isOnCooldown: mockIsOnCooldown,
  setCooldown: mockSetCooldown,
}))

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
    mockQueueStats.mockClear()
    mockIsOnCooldown.mockClear()
    mockSetCooldown.mockClear()
    mockShowToast.mockClear()
    mockLogError.mockClear()
    mockLogDebug.mockClear()

    mockQueueStats.mockImplementation(async () => ({ total: 0, thisProject: 0, otherProjects: 0 }))
    mockIsOnCooldown.mockImplementation(async () => false)
    mockSetCooldown.mockImplementation(async () => {})
    mockShowToast.mockImplementation(async () => {})

    mockContext = {
      client: {
        tui: {
          showToast: mockShowToast,
        },
      } as unknown as ReflectContext["client"],
      directory: "/test",
    }

    hook = createSessionStartHook(mockContext, {
      queueStats: mockQueueStats,
      isOnCooldown: mockIsOnCooldown,
      setCooldown: mockSetCooldown,
    })
  })

  describe("event filtering", () => {
    test("processes session.created events", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 1, thisProject: 1, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      expect(mockQueueStats).toHaveBeenCalledTimes(1)
    })

    test("ignores non-session.created events", async () => {
      await hook({
        event: { type: "session.ended" },
      })

      expect(mockQueueStats).not.toHaveBeenCalled()
      expect(mockShowToast).not.toHaveBeenCalled()
    })

    test("ignores session.updated events", async () => {
      await hook({
        event: { type: "session.updated" },
      })

      expect(mockQueueStats).not.toHaveBeenCalled()
    })

    test("ignores message events", async () => {
      await hook({
        event: { type: "message.created" },
      })

      expect(mockQueueStats).not.toHaveBeenCalled()
    })
  })

  describe("toast display", () => {
    test("shows toast when queue has entries", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 3, thisProject: 3, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).toHaveBeenCalledTimes(1)
      expect(mockShowToast).toHaveBeenCalledWith({
        body: {
          title: "Pending Learnings",
          message: "You have 3 learning(s) queued for this project. Run /reflect to consolidate.",
          variant: "info",
          duration: 5000,
        },
      })
    })

    test("shows toast for single entry", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 1, thisProject: 1, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).toHaveBeenCalled()
      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.message).toContain("1 learning(s)")
    })

    test("shows toast for large queue", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 99, thisProject: 99, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).toHaveBeenCalled()
      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.message).toContain("99 learning(s)")
    })

    test("toast has info variant", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 5, thisProject: 5, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.variant).toBe("info")
    })

    test("toast has 5 second duration", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 5, thisProject: 5, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.duration).toBe(5000)
    })

    test("toast title is 'Pending Learnings'", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 2, thisProject: 2, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      const call = mockShowToast.mock.calls[0][0]
      expect(call.body.title).toBe("Pending Learnings")
    })

    test("toast message mentions /reflect command", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 3, thisProject: 3, otherProjects: 0 }))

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
      mockQueueStats.mockImplementation(async () => ({ total: 0, thisProject: 0, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).not.toHaveBeenCalled()
    })

    test("calls queueSize even when queue is empty", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 0, thisProject: 0, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      expect(mockQueueStats).toHaveBeenCalledTimes(1)
    })
  })

  describe("error handling", () => {
    test("handles queueSize() errors gracefully", async () => {
      mockQueueStats.mockImplementation(async () => {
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
      mockQueueStats.mockImplementation(async () => ({ total: 3, thisProject: 3, otherProjects: 0 }))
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
      mockQueueStats.mockImplementation(async () => ({ total: 2, thisProject: 2, otherProjects: 0 }))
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
      mockQueueStats.mockImplementation(async () => ({ total: 5, thisProject: 5, otherProjects: 0 }))
      mockShowToast.mockImplementation(async () => {
        throw new Error("Critical toast failure")
      })

      await expect(hook({
        event: { type: "session.created" },
      })).resolves.toBeUndefined()
    })

    test("logs outer errors with error level", async () => {
      mockQueueStats.mockImplementation(async () => {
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
      mockQueueStats.mockImplementation(async () => ({ total: 1, thisProject: 1, otherProjects: 0 }))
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
      mockQueueStats.mockImplementation(async () => ({ total: 2, thisProject: 2, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      expect(mockQueueStats).toHaveBeenCalledTimes(1)
    })

    test("does not call queueSize for other events", async () => {
      await hook({
        event: { type: "session.ended" },
      })

      expect(mockQueueStats).not.toHaveBeenCalled()
    })

    test("passes project directory to queueSize", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 1, thisProject: 1, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      expect(mockQueueStats).toHaveBeenCalledWith("/test")
    })
  })

  describe("cooldown behavior", () => {
    test("skips toast when on cooldown", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 3, thisProject: 3, otherProjects: 0 }))
      mockIsOnCooldown.mockImplementation(async () => true)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).not.toHaveBeenCalled()
      expect(mockSetCooldown).not.toHaveBeenCalled()
    })

    test("logs debug message when on cooldown", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 3, thisProject: 3, otherProjects: 0 }))
      mockIsOnCooldown.mockImplementation(async () => true)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockLogDebug).toHaveBeenCalledWith(
        "Session start notification on cooldown, skipping"
      )
    })

    test("sets cooldown after showing toast", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 3, thisProject: 3, otherProjects: 0 }))
      mockIsOnCooldown.mockImplementation(async () => false)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockSetCooldown).toHaveBeenCalledTimes(1)
      expect(mockSetCooldown).toHaveBeenCalledWith(
        "session-start:/test",
        5 * 60 * 1000
      )
    })

    test("does not set cooldown when on cooldown", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 3, thisProject: 3, otherProjects: 0 }))
      mockIsOnCooldown.mockImplementation(async () => true)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockSetCooldown).not.toHaveBeenCalled()
    })

    test("uses project-scoped cooldown key", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 1, thisProject: 1, otherProjects: 0 }))
      mockIsOnCooldown.mockImplementation(async () => false)

      await hook({
        event: { type: "session.created" },
      })

      expect(mockSetCooldown.mock.calls[0][0]).toContain("session-start:")
      expect(mockSetCooldown.mock.calls[0][0]).toContain("/test")
    })
  })

  describe("event properties", () => {
    test("handles events with properties", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 1, thisProject: 1, otherProjects: 0 }))

      await hook({
        event: {
          type: "session.created",
          properties: { foo: "bar", baz: 123 },
        },
      })

      expect(mockShowToast).toHaveBeenCalled()
    })

    test("handles events without properties", async () => {
      mockQueueStats.mockImplementation(async () => ({ total: 1, thisProject: 1, otherProjects: 0 }))

      await hook({
        event: { type: "session.created" },
      })

      expect(mockShowToast).toHaveBeenCalled()
    })
  })
})
