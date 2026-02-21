import { describe, test, expect } from "bun:test"
import { MessageNormalizer } from "../../src/parsing/message-normalizer"

describe("MessageNormalizer", () => {
  const normalizer = new MessageNormalizer()

  describe("normalize() dispatcher", () => {
    test("routes message type to normalizeUserMessage", () => {
      const data = {
        type: "message",
        info: { id: "1", timestamp: 1000, role: "user" },
        parts: [{ type: "text", text: "hello" }],
      }
      const result = normalizer.normalize(data)
      expect(result?.type).toBe("message")
    })

    test("routes tool_use type to normalizeToolUse", () => {
      const data = {
        type: "tool_use",
        info: { id: "2", timestamp: 2000, name: "test-tool" },
        state: { status: "success" },
      }
      const result = normalizer.normalize(data)
      expect(result?.type).toBe("tool_use")
    })

    test("routes tool_result type to normalizeToolResult", () => {
      const data = {
        type: "tool_result",
        info: { id: "3", timestamp: 3000 },
        state: { output: "result" },
      }
      const result = normalizer.normalize(data)
      expect(result?.type).toBe("tool_result")
    })

    test("routes thinking type to normalizeThinking", () => {
      const data = {
        type: "thinking",
        info: { id: "4", timestamp: 4000 },
        parts: [{ type: "text", text: "thinking..." }],
      }
      const result = normalizer.normalize(data)
      expect(result?.type).toBe("thinking")
    })

    test("returns null for unknown type", () => {
      const data = {
        type: "unknown",
        info: { id: "5", timestamp: 5000 },
      }
      const result = normalizer.normalize(data)
      expect(result).toBeNull()
    })

    test("uses Date.now() when timestamp missing", () => {
      const before = Date.now()
      const data = {
        type: "thinking",
        parts: [{ type: "text", text: "test" }],
      }
      const result = normalizer.normalize(data)
      const after = Date.now()
      expect(result?.timestamp).toBeGreaterThanOrEqual(before)
      expect(result?.timestamp).toBeLessThanOrEqual(after)
    })
  })

  describe("normalizeUserMessage", () => {
    test("normalizes standard user message", () => {
      const data = {
        type: "message",
        info: { id: "msg-1", timestamp: 1000, role: "user" },
        parts: [{ type: "text", text: "Hello world" }],
      }
      const result = normalizer.normalize(data)
      expect(result).toEqual({
        type: "message",
        timestamp: 1000,
        role: "user",
        content: "Hello world",
        metadata: { id: "msg-1" },
      })
    })

    test("defaults role to user when missing", () => {
      const data = {
        type: "message",
        info: { id: "msg-2", timestamp: 2000 },
        parts: [{ type: "text", text: "test" }],
      }
      const result = normalizer.normalize(data)
      expect(result?.role).toBe("user")
    })

    test("preserves assistant role", () => {
      const data = {
        type: "message",
        info: { id: "msg-3", timestamp: 3000, role: "assistant" },
        parts: [{ type: "text", text: "response" }],
      }
      const result = normalizer.normalize(data)
      expect(result?.role).toBe("assistant")
    })

    test("preserves system role", () => {
      const data = {
        type: "message",
        info: { id: "msg-4", timestamp: 4000, role: "system" },
        parts: [{ type: "text", text: "system message" }],
      }
      const result = normalizer.normalize(data)
      expect(result?.role).toBe("system")
    })

    test("joins multiple text parts with newlines", () => {
      const data = {
        type: "message",
        info: { timestamp: 5000 },
        parts: [
          { type: "text", text: "line 1" },
          { type: "text", text: "line 2" },
          { type: "text", text: "line 3" },
        ],
      }
      const result = normalizer.normalize(data)
      expect(result?.content).toBe("line 1\nline 2\nline 3")
    })

    test("filters out non-text parts", () => {
      const data = {
        type: "message",
        info: { timestamp: 6000 },
        parts: [
          { type: "text", text: "text 1" },
          { type: "image", url: "http://example.com" },
          { type: "text", text: "text 2" },
        ],
      }
      const result = normalizer.normalize(data)
      expect(result?.content).toBe("text 1\ntext 2")
    })

    test("returns null when parts array is empty", () => {
      const data = {
        type: "message",
        info: { timestamp: 7000 },
        parts: [],
      }
      const result = normalizer.normalize(data)
      expect(result).toBeNull()
    })

    test("returns null when parts is missing", () => {
      const data = {
        type: "message",
        info: { timestamp: 8000 },
      }
      const result = normalizer.normalize(data)
      expect(result).toBeNull()
    })

    test("returns null when no text parts found", () => {
      const data = {
        type: "message",
        info: { timestamp: 9000 },
        parts: [
          { type: "image", url: "test.jpg" },
          { type: "file", name: "doc.pdf" },
        ],
      }
      const result = normalizer.normalize(data)
      expect(result).toBeNull()
    })

    test("filters out text parts without text field", () => {
      const data = {
        type: "message",
        info: { timestamp: 10000 },
        parts: [
          { type: "text", text: "valid" },
          { type: "text" },
          { type: "text", text: "also valid" },
        ],
      }
      const result = normalizer.normalize(data)
      expect(result?.content).toBe("valid\nalso valid")
    })
  })

  describe("normalizeToolUse", () => {
    test("normalizes tool use with all fields", () => {
      const data = {
        type: "tool_use",
        info: { id: "tool-1", timestamp: 1000, name: "test-tool" },
        state: {
          status: "success",
          input: { arg1: "value1", arg2: "value2" },
          output: "tool output",
        },
      }
      const result = normalizer.normalize(data)
      expect(result?.type).toBe("tool_use")
      expect(result?.role).toBe("assistant")
      expect(result?.content).toContain("[Tool: test-tool]")
      expect(result?.content).toContain("Status: success")
      expect(result?.content).toContain("Input:")
      expect(result?.content).toContain("value1")
      expect(result?.content).toContain("Output: tool output")
      expect(result?.metadata).toEqual({
        id: "tool-1",
        toolName: "test-tool",
        status: "success",
      })
    })

    test("defaults tool name to unknown", () => {
      const data = {
        type: "tool_use",
        info: { timestamp: 2000 },
        state: { status: "running" },
      }
      const result = normalizer.normalize(data)
      expect(result?.content).toContain("[Tool: unknown]")
    })

    test("defaults status to unknown", () => {
      const data = {
        type: "tool_use",
        info: { timestamp: 3000, name: "my-tool" },
        state: {},
      }
      const result = normalizer.normalize(data)
      expect(result?.content).toContain("Status: unknown")
    })

    test("handles empty input object", () => {
      const data = {
        type: "tool_use",
        info: { timestamp: 4000, name: "my-tool" },
        state: { status: "success", input: {} },
      }
      const result = normalizer.normalize(data)
      expect(result?.content).not.toContain("Input:")
    })

    test("handles missing input", () => {
      const data = {
        type: "tool_use",
        info: { timestamp: 5000, name: "my-tool" },
        state: { status: "success" },
      }
      const result = normalizer.normalize(data)
      expect(result?.content).not.toContain("Input:")
    })

    test("formats string output", () => {
      const data = {
        type: "tool_use",
        info: { timestamp: 6000, name: "my-tool" },
        state: { status: "success", output: "string result" },
      }
      const result = normalizer.normalize(data)
      expect(result?.content).toContain("Output: string result")
    })

    test("formats object output as JSON", () => {
      const data = {
        type: "tool_use",
        info: { timestamp: 7000, name: "my-tool" },
        state: { status: "success", output: { key: "value", num: 42 } },
      }
      const result = normalizer.normalize(data)
      expect(result?.content).toContain("Output:")
      expect(result?.content).toContain('"key"')
      expect(result?.content).toContain('"value"')
    })

    test("skips output when undefined", () => {
      const data = {
        type: "tool_use",
        info: { timestamp: 8000, name: "my-tool" },
        state: { status: "running", output: undefined },
      }
      const result = normalizer.normalize(data)
      expect(result?.content).not.toContain("Output:")
    })

    test("skips output when null", () => {
      const data = {
        type: "tool_use",
        info: { timestamp: 9000, name: "my-tool" },
        state: { status: "running", output: null },
      }
      const result = normalizer.normalize(data)
      expect(result?.content).not.toContain("Output:")
    })

    test("returns null when state is missing", () => {
      const data = {
        type: "tool_use",
        info: { timestamp: 10000, name: "my-tool" },
      }
      const result = normalizer.normalize(data)
      expect(result).toBeNull()
    })
  })

  describe("normalizeToolResult", () => {
    test("normalizes tool result with string output", () => {
      const data = {
        type: "tool_result",
        info: { id: "result-1", timestamp: 1000 },
        state: { output: "operation succeeded" },
      }
      const result = normalizer.normalize(data)
      expect(result).toEqual({
        type: "tool_result",
        timestamp: 1000,
        role: "system",
        content: "operation succeeded",
        metadata: { id: "result-1" },
      })
    })

    test("normalizes tool result with object output", () => {
      const data = {
        type: "tool_result",
        info: { id: "result-2", timestamp: 2000 },
        state: { output: { status: "ok", data: [1, 2, 3] } },
      }
      const result = normalizer.normalize(data)
      expect(result?.content).toContain('"status"')
      expect(result?.content).toContain('"ok"')
      expect(result?.content).toContain('"data"')
    })

    test("returns null when state is missing", () => {
      const data = {
        type: "tool_result",
        info: { timestamp: 3000 },
      }
      const result = normalizer.normalize(data)
      expect(result).toBeNull()
    })

    test("returns null when output is missing", () => {
      const data = {
        type: "tool_result",
        info: { timestamp: 4000 },
        state: {},
      }
      const result = normalizer.normalize(data)
      expect(result).toBeNull()
    })
  })

  describe("normalizeThinking", () => {
    test("normalizes thinking message", () => {
      const data = {
        type: "thinking",
        info: { id: "think-1", timestamp: 1000 },
        parts: [{ type: "text", text: "analyzing problem..." }],
      }
      const result = normalizer.normalize(data)
      expect(result).toEqual({
        type: "thinking",
        timestamp: 1000,
        role: "assistant",
        content: "analyzing problem...",
        metadata: { id: "think-1" },
      })
    })

    test("joins multiple text parts", () => {
      const data = {
        type: "thinking",
        info: { timestamp: 2000 },
        parts: [
          { type: "text", text: "first thought" },
          { type: "text", text: "second thought" },
        ],
      }
      const result = normalizer.normalize(data)
      expect(result?.content).toBe("first thought\nsecond thought")
    })

    test("filters out non-text parts", () => {
      const data = {
        type: "thinking",
        info: { timestamp: 3000 },
        parts: [
          { type: "text", text: "thinking" },
          { type: "other", data: "ignored" },
        ],
      }
      const result = normalizer.normalize(data)
      expect(result?.content).toBe("thinking")
    })

    test("returns null when parts is empty", () => {
      const data = {
        type: "thinking",
        info: { timestamp: 4000 },
        parts: [],
      }
      const result = normalizer.normalize(data)
      expect(result).toBeNull()
    })

    test("returns null when parts is missing", () => {
      const data = {
        type: "thinking",
        info: { timestamp: 5000 },
      }
      const result = normalizer.normalize(data)
      expect(result).toBeNull()
    })

    test("returns null when no text parts found", () => {
      const data = {
        type: "thinking",
        info: { timestamp: 6000 },
        parts: [{ type: "image", url: "diagram.png" }],
      }
      const result = normalizer.normalize(data)
      expect(result).toBeNull()
    })
  })
})
