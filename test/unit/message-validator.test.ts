import { describe, test, expect } from "bun:test"
import { MessageValidator } from "../../src/parsing/message-validator"

describe("MessageValidator", () => {
  const validator = new MessageValidator()

  describe("valid messages", () => {
    test("validates object with type string", () => {
      const result = validator.validate({ type: "message" })
      expect(result).toBe(true)
    })

    test("validates object with type and other fields", () => {
      const result = validator.validate({
        type: "message",
        info: { id: "123", role: "user" },
        parts: [{ type: "text", text: "hello" }],
      })
      expect(result).toBe(true)
    })

    test("validates object with empty type string", () => {
      const result = validator.validate({ type: "" })
      expect(result).toBe(true)
    })

    test("validates object with complex nested structure", () => {
      const result = validator.validate({
        type: "tool_use",
        info: { id: "456", timestamp: 123456 },
        state: { status: "success", input: { foo: "bar" } },
        parts: [],
      })
      expect(result).toBe(true)
    })
  })

  describe("invalid messages", () => {
    test("rejects null", () => {
      const result = validator.validate(null)
      expect(result).toBe(false)
    })

    test("rejects undefined", () => {
      const result = validator.validate(undefined)
      expect(result).toBe(false)
    })

    test("rejects string", () => {
      const result = validator.validate("not an object")
      expect(result).toBe(false)
    })

    test("rejects number", () => {
      const result = validator.validate(42)
      expect(result).toBe(false)
    })

    test("rejects boolean", () => {
      const result = validator.validate(true)
      expect(result).toBe(false)
    })

    test("rejects array", () => {
      const result = validator.validate([{ type: "message" }])
      expect(result).toBe(false)
    })

    test("rejects object without type field", () => {
      const result = validator.validate({ info: { id: "123" } })
      expect(result).toBe(false)
    })

    test("rejects object with non-string type", () => {
      const result = validator.validate({ type: 123 })
      expect(result).toBe(false)
    })

    test("rejects object with null type", () => {
      const result = validator.validate({ type: null })
      expect(result).toBe(false)
    })

    test("rejects object with undefined type", () => {
      const result = validator.validate({ type: undefined })
      expect(result).toBe(false)
    })

    test("rejects object with object type", () => {
      const result = validator.validate({ type: { value: "message" } })
      expect(result).toBe(false)
    })

    test("rejects empty object", () => {
      const result = validator.validate({})
      expect(result).toBe(false)
    })
  })
})
