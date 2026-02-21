import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { SessionParser } from "../../src/parsing/session-parser";
import { writeFile, unlink, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("SessionParser", () => {
  let parser: SessionParser;
  let testDir: string;

  beforeEach(async () => {
    parser = new SessionParser();
    testDir = join(tmpdir(), `opencode-reflect-test-${Date.now()}`);
    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    try {
      await unlink(join(testDir, "test.jsonl"));
    } catch {}
  });

  describe("parseLine", () => {
    it("parses user message", () => {
      const line = JSON.stringify({
        type: "message",
        info: { id: "msg_1", timestamp: 1234567890, role: "user" },
        parts: [{ type: "text", text: "Hello" }],
      });

      const message = parser.parseLine(line);
      expect(message).toEqual({
        type: "message",
        timestamp: 1234567890,
        role: "user",
        content: "Hello",
        metadata: { id: "msg_1" },
      });
    });

    it("parses assistant message", () => {
      const line = JSON.stringify({
        type: "message",
        info: { id: "msg_2", timestamp: 1234567891, role: "assistant" },
        parts: [{ type: "text", text: "Hi there" }],
      });

      const message = parser.parseLine(line);
      expect(message).toEqual({
        type: "message",
        timestamp: 1234567891,
        role: "assistant",
        content: "Hi there",
        metadata: { id: "msg_2" },
      });
    });

    it("extracts text from tool_use output", () => {
      const line = JSON.stringify({
        type: "tool_use",
        info: { id: "tool_1", timestamp: 1234567892, name: "bash" },
        state: { 
          status: "success", 
          input: { command: "ls" }, 
          output: "file1.txt\nfile2.txt" 
        },
      });

      const message = parser.parseLine(line);
      expect(message?.content).toContain("file1.txt");
      expect(message?.content).toContain("file2.txt");
      expect(message?.type).toBe("tool_use");
      expect(message?.metadata?.toolName).toBe("bash");
      expect(message?.metadata?.status).toBe("success");
    });

    it("handles tool_use with object output", () => {
      const line = JSON.stringify({
        type: "tool_use",
        info: { id: "tool_2", timestamp: 1234567893, name: "read" },
        state: {
          status: "success",
          input: { filePath: "/foo/bar.txt" },
          output: { lines: ["line 1", "line 2"], totalLines: 2 },
        },
      });

      const message = parser.parseLine(line);
      expect(message?.content).toContain("line 1");
      expect(message?.content).toContain("line 2");
    });

    it("handles tool_use with rejected status", () => {
      const line = JSON.stringify({
        type: "tool_use",
        info: { id: "tool_3", timestamp: 1234567894, name: "edit" },
        state: {
          status: "rejected",
          input: { filePath: "/foo", oldString: "bar", newString: "baz" },
        },
      });

      const message = parser.parseLine(line);
      expect(message?.content).toContain("Status: rejected");
      expect(message?.metadata?.status).toBe("rejected");
    });

    it("parses multiple text parts", () => {
      const line = JSON.stringify({
        type: "message",
        info: { id: "msg_3", timestamp: 1234567895, role: "user" },
        parts: [
          { type: "text", text: "Part 1" },
          { type: "text", text: "Part 2" },
        ],
      });

      const message = parser.parseLine(line);
      expect(message?.content).toContain("Part 1");
      expect(message?.content).toContain("Part 2");
    });

    it("skips malformed JSON", () => {
      const line = "{ invalid json }";
      const message = parser.parseLine(line);
      expect(message).toBeNull();
    });

    it("skips messages without parts", () => {
      const line = JSON.stringify({
        type: "message",
        info: { id: "msg_4", timestamp: 1234567896, role: "user" },
        parts: [],
      });

      const message = parser.parseLine(line);
      expect(message).toBeNull();
    });

    it("skips tool_use without state", () => {
      const line = JSON.stringify({
        type: "tool_use",
        info: { id: "tool_4", timestamp: 1234567897, name: "bash" },
      });

      const message = parser.parseLine(line);
      expect(message).toBeNull();
    });

    it("handles thinking type", () => {
      const line = JSON.stringify({
        type: "thinking",
        info: { id: "think_1", timestamp: 1234567898 },
        parts: [{ type: "text", text: "Let me think about this..." }],
      });

      const message = parser.parseLine(line);
      expect(message).toEqual({
        type: "thinking",
        timestamp: 1234567898,
        role: "assistant",
        content: "Let me think about this...",
        metadata: { id: "think_1" },
      });
    });
  });

  describe("validate", () => {
    it("validates correct JSON", () => {
      const line = JSON.stringify({ type: "message", info: {} });
      expect(parser.validate(line)).toBe(true);
    });

    it("rejects malformed JSON", () => {
      const line = "{ invalid }";
      expect(parser.validate(line)).toBe(false);
    });

    it("rejects empty string", () => {
      expect(parser.validate("")).toBe(false);
    });

    it("rejects whitespace-only string", () => {
      expect(parser.validate("   ")).toBe(false);
    });

    it("rejects JSON without type field", () => {
      const line = JSON.stringify({ info: { id: "msg_1" } });
      expect(parser.validate(line)).toBe(false);
    });

    it("rejects non-object JSON", () => {
      const line = JSON.stringify(["array", "not", "object"]);
      expect(parser.validate(line)).toBe(false);
    });
  });

  describe("parse (streaming)", () => {
    it("parses multiple messages from file", async () => {
      const filePath = join(testDir, "test.jsonl");
      const lines = [
        JSON.stringify({
          type: "message",
          info: { id: "msg_1", timestamp: 1, role: "user" },
          parts: [{ type: "text", text: "Hello" }],
        }),
        JSON.stringify({
          type: "message",
          info: { id: "msg_2", timestamp: 2, role: "assistant" },
          parts: [{ type: "text", text: "Hi" }],
        }),
        JSON.stringify({
          type: "tool_use",
          info: { id: "tool_1", timestamp: 3, name: "bash" },
          state: { status: "success", input: {}, output: "ok" },
        }),
      ];

      await writeFile(filePath, lines.join("\n"));

      const messages = [];
      for await (const message of parser.parse(filePath)) {
        messages.push(message);
      }

      expect(messages.length).toBe(3);
      expect(messages[0].content).toBe("Hello");
      expect(messages[1].content).toBe("Hi");
      expect(messages[2].content).toContain("ok");
    });

    it("skips empty lines", async () => {
      const filePath = join(testDir, "test.jsonl");
      const lines = [
        JSON.stringify({
          type: "message",
          info: { id: "msg_1", timestamp: 1, role: "user" },
          parts: [{ type: "text", text: "Line 1" }],
        }),
        "",
        JSON.stringify({
          type: "message",
          info: { id: "msg_2", timestamp: 2, role: "user" },
          parts: [{ type: "text", text: "Line 2" }],
        }),
        "   ",
      ];

      await writeFile(filePath, lines.join("\n"));

      const messages = [];
      for await (const message of parser.parse(filePath)) {
        messages.push(message);
      }

      expect(messages.length).toBe(2);
    });

    it("skips malformed lines", async () => {
      const filePath = join(testDir, "test.jsonl");
      const lines = [
        JSON.stringify({
          type: "message",
          info: { id: "msg_1", timestamp: 1, role: "user" },
          parts: [{ type: "text", text: "Valid" }],
        }),
        "{ invalid json",
        JSON.stringify({
          type: "message",
          info: { id: "msg_2", timestamp: 2, role: "user" },
          parts: [{ type: "text", text: "Also valid" }],
        }),
      ];

      await writeFile(filePath, lines.join("\n"));

      const messages = [];
      for await (const message of parser.parse(filePath)) {
        messages.push(message);
      }

      expect(messages.length).toBe(2);
      expect(messages[0].content).toBe("Valid");
      expect(messages[1].content).toBe("Also valid");
    });

    it("handles large files", async () => {
      const filePath = join(testDir, "test.jsonl");
      const lines = [];

      for (let i = 0; i < 10000; i++) {
        lines.push(
          JSON.stringify({
            type: "message",
            info: { id: `msg_${i}`, timestamp: i, role: "user" },
            parts: [{ type: "text", text: `Message ${i}` }],
          })
        );
      }

      await writeFile(filePath, lines.join("\n"));

      let count = 0;
      for await (const message of parser.parse(filePath)) {
        count++;
      }

      expect(count).toBe(10000);
    });
  });
});
