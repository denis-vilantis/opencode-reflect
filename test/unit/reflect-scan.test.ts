import { describe, test, expect, beforeEach, mock } from "bun:test"
import { createReflectScanTool } from "../../src/tools/reflect-scan"
import type { ReflectContext } from "../../src/index"

const mockSessionList = mock(async () => ({ data: [] }))
const mockSessionMessages = mock(async () => ({ data: [] }))

const mockClient = {
  session: {
    list: mockSessionList,
    messages: mockSessionMessages,
  },
}

const mockSessionFind = mock(async () => [])
const mockBatchParse = mock(async () => [])

describe("createReflectScanTool", () => {
  const mockContext: ReflectContext = {
    client: mockClient as unknown as ReflectContext["client"],
    directory: "/test/dir",
  }

  const mockToolContext = { sessionID: "ses_current" }

  let tool: ReturnType<typeof createReflectScanTool>

  beforeEach(() => {
    mockSessionList.mockClear()
    mockSessionMessages.mockClear()
    mockSessionFind.mockClear()
    mockBatchParse.mockClear()

    mockSessionList.mockImplementation(async () => ({ data: [] }))
    mockSessionMessages.mockImplementation(async () => ({ data: [] }))

    tool = createReflectScanTool(mockContext)
  })

  describe("SDK API scan mode (default)", () => {
    describe("session_id parameter", () => {
      test("scans specific session when session_id provided", async () => {
        mockSessionMessages.mockImplementation(async ({ path }: any) => {
          if (path.id === "ses_specific") {
            return {
              data: [{
                info: { id: "msg_1", role: "user", time: { created: 123456 } },
                parts: [{ type: "text", text: "no, that's wrong - use mkIf here" }],
              }],
            }
          }
          return { data: [] }
        })

        const result = await tool.execute({ session_id: "ses_specific" }, mockToolContext)

        expect(result).toContain("1 potential learning(s)")
        expect(result).toContain("1 session(s)")
        expect(mockSessionMessages).toHaveBeenCalledWith(
          expect.objectContaining({
            path: { id: "ses_specific" },
          })
        )
        expect(mockSessionList).not.toHaveBeenCalled()
      })

      test("scans current session when no session_id provided", async () => {
        mockSessionList.mockImplementation(async () => ({ 
          data: [{ id: "ses_other" }] 
        }))

        mockSessionMessages.mockImplementation(async ({ path }: any) => {
          return { data: [] }
        })

        await tool.execute({}, mockToolContext)

        expect(mockSessionMessages).toHaveBeenCalledWith(
          expect.objectContaining({
            path: { id: "ses_current" },
          })
        )
      })
    })

    describe("limit parameter", () => {
      test("defaults to 5 sessions when no limit provided", async () => {
        mockSessionList.mockImplementation(async () => ({ 
          data: Array.from({ length: 10 }, (_, i) => ({ id: `ses_${i}` }))
        }))

        mockSessionMessages.mockImplementation(async () => ({ data: [] }))

        await tool.execute({}, mockToolContext)

        expect(mockSessionMessages).toHaveBeenCalledTimes(5)
      })

      test("respects custom limit up to MAX (20)", async () => {
        mockSessionList.mockImplementation(async () => ({ 
          data: Array.from({ length: 30 }, (_, i) => ({ id: `ses_${i}` }))
        }))

        mockSessionMessages.mockImplementation(async () => ({ data: [] }))

        await tool.execute({ limit: 10 }, mockToolContext)

        expect(mockSessionMessages).toHaveBeenCalledTimes(10)
      })

      test("caps limit at MAX (20) even if higher value provided", async () => {
        mockSessionList.mockImplementation(async () => ({ 
          data: Array.from({ length: 50 }, (_, i) => ({ id: `ses_${i}` }))
        }))

        mockSessionMessages.mockImplementation(async () => ({ data: [] }))

        await tool.execute({ limit: 100 }, mockToolContext)

        expect(mockSessionMessages).toHaveBeenCalledTimes(20)
      })

      test("clamps limit: 0 to 1, scans only current session", async () => {
        mockSessionList.mockImplementation(async () => ({
          data: Array.from({ length: 10 }, (_, i) => ({ id: `ses_${i}` }))
        }))

        mockSessionMessages.mockImplementation(async () => ({ data: [] }))

        await tool.execute({ limit: 0 }, mockToolContext)

        expect(mockSessionMessages).toHaveBeenCalledTimes(1)
      })

      test("clamps negative limit to 1, scans only current session", async () => {
        mockSessionList.mockImplementation(async () => ({
          data: Array.from({ length: 10 }, (_, i) => ({ id: `ses_${i}` }))
        }))

        mockSessionMessages.mockImplementation(async () => ({ data: [] }))

        await tool.execute({ limit: -5 }, mockToolContext)

        expect(mockSessionMessages).toHaveBeenCalledTimes(1)
      })

      test("includes current session in scan regardless of limit", async () => {
        mockSessionList.mockImplementation(async () => ({ 
          data: [{ id: "ses_current" }, { id: "ses_other" }]
        }))

        mockSessionMessages.mockImplementation(async ({ path }: any) => {
          return { data: [] }
        })

        await tool.execute({ limit: 1 }, mockToolContext)

        expect(mockSessionMessages).toHaveBeenCalledWith(
          expect.objectContaining({
            path: { id: "ses_current" },
          })
        )
      })

      test("does not double-count current session when it appears in session.list()", async () => {
        // In production, the current session IS in session.list() — it must be deduped
        mockSessionList.mockImplementation(async () => ({
          data: [
            { id: "ses_current" },  // current session appears in list
            { id: "ses_other_1" },
            { id: "ses_other_2" },
          ]
        }))

        mockSessionMessages.mockImplementation(async () => ({ data: [] }))

        await tool.execute({ limit: 3 }, mockToolContext)

        // ses_current filtered from recentSessionIds, then re-added once = 3 total, not 4
        const calledIds = mockSessionMessages.mock.calls.map((c: any) => c[0].path.id)
        expect(calledIds.filter((id: string) => id === "ses_current").length).toBe(1)
        expect(mockSessionMessages).toHaveBeenCalledTimes(3)
      })
    })

    describe("pattern detection", () => {
      test("detects user messages with patterns", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            info: { id: "msg_1", role: "user", time: { created: 123456 } },
            parts: [{ type: "text", text: "no, that's wrong - use mkIf in this project" }],
          }],
        }))

        const result = await tool.execute({ session_id: "ses_test" }, mockToolContext)

        expect(result).toContain("1 potential learning(s)")
      })

      test("skips messages without patterns", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            info: { id: "msg_1", role: "user", time: { created: 123456 } },
            parts: [{ type: "text", text: "Just a regular message" }],
          }],
        }))

        const result = await tool.execute({ session_id: "ses_test" }, mockToolContext)

        expect(result).toBe("No corrections or learnings found in scanned sessions.")
      })

      test("skips non-user messages", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [
            {
              info: { id: "msg_1", role: "assistant", time: { created: 123456 } },
              parts: [{ type: "text", text: "no, that's wrong - use mkIf here" }],
            },
          ],
        }))

        const result = await tool.execute({ session_id: "ses_test" }, mockToolContext)

        expect(result).toBe("No corrections or learnings found in scanned sessions.")
      })

      test("combines multiple text parts", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            info: { id: "msg_1", role: "user", time: { created: 123456 } },
            parts: [
              { type: "text", text: "no, that's wrong" },
              { type: "text", text: "Part two" },
            ],
          }],
        }))

        const result = await tool.execute({ session_id: "ses_test" }, mockToolContext)

        expect(result).toContain("1 potential learning(s)")
      })

      test("filters out non-text parts", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            info: { id: "msg_1", role: "user", time: { created: 123456 } },
            parts: [
              { type: "text", text: "no, that's wrong" },
              { type: "tool", tool: "test" },
              { type: "image", data: "..." },
            ],
          }],
        }))

        const result = await tool.execute({ session_id: "ses_test" }, mockToolContext)

        expect(result).toContain("1 potential learning(s)")
      })
    })

    describe("includeToolRejections parameter", () => {
      test("includes tool errors when includeToolRejections is true", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            info: { id: "msg_1", role: "assistant", time: { created: 123456 } },
            parts: [{
              type: "tool",
              tool: "test_tool",
              state: { status: "error", error: "Something went wrong" },
            }],
          }],
        }))

        const result = await tool.execute(
          { session_id: "ses_test", includeToolRejections: true }, 
          mockToolContext
        )

        expect(result).toContain("1 potential learning(s)")
        expect(result).toContain("Tool test_tool failed")
      })

      test("excludes tool errors when includeToolRejections is false", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            info: { id: "msg_1", role: "assistant", time: { created: 123456 } },
            parts: [{
              type: "tool",
              tool: "test_tool",
              state: { status: "error", error: "Something went wrong" },
            }],
          }],
        }))

        const result = await tool.execute(
          { session_id: "ses_test", includeToolRejections: false }, 
          mockToolContext
        )

        expect(result).toBe("No corrections or learnings found in scanned sessions.")
      })

      test("extracts error details from tool state", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            info: { id: "msg_1", role: "assistant", time: { created: 123456 } },
            parts: [{
              type: "tool",
              tool: "my_tool",
              state: { status: "error", error: "Network timeout" },
            }],
          }],
        }))

        const result = await tool.execute(
          { session_id: "ses_test", includeToolRejections: true }, 
          mockToolContext
        )

        expect(result).toContain("Tool my_tool failed: Network timeout")
      })

      test("handles tool parts with missing state gracefully", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            info: { id: "msg_1", role: "assistant", time: { created: 123456 } },
            parts: [{
              type: "tool",
              tool: "test_tool",
            }],
          }],
        }))

        const result = await tool.execute(
          { session_id: "ses_test", includeToolRejections: true }, 
          mockToolContext
        )

        expect(result).toBe("No corrections or learnings found in scanned sessions.")
      })

      test("only includes tool errors, not successful tools", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            info: { id: "msg_1", role: "assistant", time: { created: 123456 } },
            parts: [
              {
                type: "tool",
                tool: "success_tool",
                state: { status: "success", output: "OK" },
              },
              {
                type: "tool",
                tool: "error_tool",
                state: { status: "error", error: "Failed" },
              },
            ],
          }],
        }))

        const result = await tool.execute(
          { session_id: "ses_test", includeToolRejections: true }, 
          mockToolContext
        )

        expect(result).toContain("Tool error_tool failed")
        expect(result).not.toContain("success_tool")
      })
    })

    describe("error handling", () => {
      test("continues scanning other sessions when one fails", async () => {
        mockSessionList.mockImplementation(async () => ({ 
          data: [{ id: "ses_1" }]
        }))

        let ses1Called = false
        let currentCalled = false
        mockSessionMessages.mockImplementation(async ({ path }: any) => {
          if (path.id === "ses_current") {
            currentCalled = true
            return { data: [] }
          }
          if (path.id === "ses_1") {
            ses1Called = true
            throw new Error("Network error")
          }
          return { data: [] }
        })

        const result = await tool.execute({ limit: 2 }, mockToolContext)

        expect(ses1Called).toBe(true)
        expect(currentCalled).toBe(true)
        expect(result).toBe("No corrections or learnings found in scanned sessions.")
      })

      test("returns empty message when all sessions fail to scan", async () => {
        mockSessionMessages.mockImplementation(async () => {
          throw new Error("Network error")
        })

        const result = await tool.execute({ session_id: "ses_test" }, mockToolContext)

        expect(result).toBe("No corrections or learnings found in scanned sessions.")
      })

      test("skips messages without role field (no info.role = not matched as user)", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            // No info field — msg.info?.role is undefined, not 'user', so skipped
            parts: [{ type: "text", text: "no, that's wrong - use mkIf here" }],
          }],
        }))

        const result = await tool.execute({ session_id: "ses_test" }, mockToolContext)

        // Message is skipped because role check fails, not due to graceful handling
        expect(result).toBe("No corrections or learnings found in scanned sessions.")
      })

      test("processes messages with info but missing sub-fields", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [{
            // Has info.role but no id or time
            info: { role: "user" },
            parts: [{ type: "text", text: "no, that's wrong - use mkIf here" }],
          }],
        }))

        const result = await tool.execute({ session_id: "ses_test" }, mockToolContext)

        // Should find the pattern — missing id/time are handled gracefully
        expect(result).toContain("1 potential learning(s)")
      })
    })

    describe("output formatting", () => {
      test("reports correct count and formatting", async () => {
        mockSessionMessages.mockImplementation(async () => ({
          data: [
            {
              info: { id: "msg_1", role: "user", time: { created: 123456 } },
              parts: [{ type: "text", text: "no, that's wrong - use X not Y" }],
            },
            {
              info: { id: "msg_2", role: "user", time: { created: 123457 } },
              parts: [{ type: "text", text: "don't do that, remember this rule" }],
            },
          ],
        }))

        const result = await tool.execute({ session_id: "ses_test" }, mockToolContext)

        expect(result).toContain("2 potential learning(s)")
        expect(result).toContain("no, that's wrong - use X not Y")
        expect(result).toContain("don't do that, remember this rule")
      })
    })
  })

  describe("file discovery scan mode (historyDays)", () => {
    test("file discovery mode is triggered by historyDays parameter", async () => {
      const result = await tool.execute({ historyDays: 7 }, mockToolContext)

      expect(mockSessionList).not.toHaveBeenCalled()
      expect(mockSessionMessages).not.toHaveBeenCalled()
      expect(typeof result).toBe("string")
    })

    test("warns when session_id and historyDays are both provided", async () => {
      const result = await tool.execute({ historyDays: 7, session_id: "ses_specific" }, mockToolContext)

      expect(result).toContain("session_id is ignored when historyDays is set")
      expect(mockSessionMessages).not.toHaveBeenCalled()
    })
  })

  describe("top-level error handling", () => {
    test("catches and reports errors from session.list()", async () => {
      mockSessionList.mockImplementation(async () => {
        throw new Error("API unavailable")
      })

      const result = await tool.execute({}, mockToolContext)

      expect(result).toContain("Error scanning sessions:")
      expect(result).toContain("API unavailable")
    })
  })

  describe("tool properties", () => {
    test("has correct description", () => {
      expect(tool.description).toContain("session history")
      expect(tool.description).toContain("corrections")
      expect(tool.description).toContain("learnings")
    })

    test("has all required arguments defined", () => {
      expect(tool.args).toBeDefined()
      expect(tool.args.session_id).toBeDefined()
      expect(tool.args.limit).toBeDefined()
      expect(tool.args.historyDays).toBeDefined()
      expect(tool.args.includeToolRejections).toBeDefined()
    })
  })
})
