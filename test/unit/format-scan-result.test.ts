import { describe, test, expect } from "bun:test"
import { formatScanResults } from "../../src/utils/format-scan-result"

describe("formatScanResults", () => {
  describe("basic formatting", () => {
    test("formats single result correctly", () => {
      const results = [
        {
          timestamp: 1234567890000,
          sessionId: "ses_abc123",
          text: "User correction text",
          patterns: [{ pattern: "error", confidence: 0.9 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted).toHaveLength(1)
      expect(formatted[0]).toContain("[1]")
      expect(formatted[0]).toContain("2009-02-13T23:31:30.000Z")
      expect(formatted[0]).toContain("session: ses_abc123")
      expect(formatted[0]).toContain("Patterns: error (0.90)")
      expect(formatted[0]).toContain("Text: User correction text")
    })

    test("formats multiple results", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_001",
          text: "First result",
          patterns: [{ pattern: "pattern1", confidence: 0.8 }],
        },
        {
          timestamp: 2000000000000,
          sessionId: "ses_002",
          text: "Second result",
          patterns: [{ pattern: "pattern2", confidence: 0.7 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted).toHaveLength(2)
      expect(formatted[0]).toContain("[1]")
      expect(formatted[0]).toContain("ses_001")
      expect(formatted[1]).toContain("[2]")
      expect(formatted[1]).toContain("ses_002")
    })

    test("numbers results sequentially starting from 1", () => {
      const results = Array.from({ length: 5 }, (_, i) => ({
        timestamp: 1000000000000 + i * 1000,
        sessionId: `ses_${i}`,
        text: `Text ${i}`,
        patterns: [{ pattern: "test", confidence: 0.5 }],
      }))

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("[1]")
      expect(formatted[1]).toContain("[2]")
      expect(formatted[2]).toContain("[3]")
      expect(formatted[3]).toContain("[4]")
      expect(formatted[4]).toContain("[5]")
    })
  })

  describe("timestamp formatting", () => {
    test("formats timestamp as ISO 8601", () => {
      const results = [
        {
          timestamp: 1609459200000,
          sessionId: "ses_test",
          text: "Test",
          patterns: [{ pattern: "test", confidence: 0.5 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("2021-01-01T00:00:00.000Z")
    })

    test("handles different timestamps correctly", () => {
      const results = [
        {
          timestamp: 0,
          sessionId: "ses_epoch",
          text: "Epoch",
          patterns: [{ pattern: "test", confidence: 0.5 }],
        },
        {
          timestamp: Date.now(),
          sessionId: "ses_now",
          text: "Now",
          patterns: [{ pattern: "test", confidence: 0.5 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("1970-01-01T00:00:00.000Z")
      expect(formatted[1]).toContain("T")
      expect(formatted[1]).toContain("Z")
    })
  })

  describe("pattern formatting", () => {
    test("formats single pattern with confidence", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "Test",
          patterns: [{ pattern: "error", confidence: 0.95 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("Patterns: error (0.95)")
    })

    test("formats multiple patterns separated by commas", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "Test",
          patterns: [
            { pattern: "error", confidence: 0.9 },
            { pattern: "wrong", confidence: 0.8 },
            { pattern: "mistake", confidence: 0.7 },
          ],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("error (0.90), wrong (0.80), mistake (0.70)")
    })

    test("formats confidence to 2 decimal places", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "Test",
          patterns: [
            { pattern: "test1", confidence: 0.123456 },
            { pattern: "test2", confidence: 0.999999 },
            { pattern: "test3", confidence: 0.5 },
          ],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("test1 (0.12)")
      expect(formatted[0]).toContain("test2 (1.00)")
      expect(formatted[0]).toContain("test3 (0.50)")
    })

    test("handles zero confidence", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "Test",
          patterns: [{ pattern: "test", confidence: 0 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("test (0.00)")
    })

    test("handles confidence of 1", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "Test",
          patterns: [{ pattern: "test", confidence: 1 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("test (1.00)")
    })
  })

  describe("text formatting", () => {
    test("preserves original text", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "This is the exact text that should appear",
          patterns: [{ pattern: "test", confidence: 0.5 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("Text: This is the exact text that should appear")
    })

    test("handles multiline text", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "Line 1\nLine 2\nLine 3",
          patterns: [{ pattern: "test", confidence: 0.5 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("Line 1\nLine 2\nLine 3")
    })

    test("handles long text without truncation", () => {
      const longText = "a".repeat(1000)
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: longText,
          patterns: [{ pattern: "test", confidence: 0.5 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain(longText)
    })

    test("handles special characters in text", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "Text with $pecial ch@racters & symbols!",
          patterns: [{ pattern: "test", confidence: 0.5 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("Text with $pecial ch@racters & symbols!")
    })
  })

  describe("edge cases", () => {
    test("handles empty array", () => {
      const formatted = formatScanResults([])

      expect(formatted).toEqual([])
      expect(formatted).toHaveLength(0)
    })

    test("handles empty patterns array", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "Text with no patterns",
          patterns: [],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("Patterns: ")
      expect(formatted[0]).toContain("Text: Text with no patterns")
    })

    test("handles empty text", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "",
          patterns: [{ pattern: "test", confidence: 0.5 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("Text: ")
    })

    test("handles empty session ID", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "",
          text: "Test",
          patterns: [{ pattern: "test", confidence: 0.5 }],
        },
      ]

      const formatted = formatScanResults(results)

      expect(formatted[0]).toContain("session: ")
    })
  })

  describe("output structure", () => {
    test("includes all required fields in correct order", () => {
      const results = [
        {
          timestamp: 1234567890000,
          sessionId: "ses_test",
          text: "Test text",
          patterns: [{ pattern: "error", confidence: 0.9 }],
        },
      ]

      const formatted = formatScanResults(results)
      const lines = formatted[0].split("\n")

      expect(lines[0]).toMatch(/^\[1\]/)
      expect(lines[0]).toContain("2009-02-13T23:31:30.000Z")
      expect(lines[0]).toContain("session: ses_test")
      expect(lines[1]).toContain("Patterns:")
      expect(lines[2]).toContain("Text:")
    })

    test("uses correct indentation for patterns and text", () => {
      const results = [
        {
          timestamp: 1000000000000,
          sessionId: "ses_test",
          text: "Test",
          patterns: [{ pattern: "test", confidence: 0.5 }],
        },
      ]

      const formatted = formatScanResults(results)
      const lines = formatted[0].split("\n")

      expect(lines[1]).toMatch(/^    Patterns:/)
      expect(lines[2]).toMatch(/^    Text:/)
    })
  })
})
