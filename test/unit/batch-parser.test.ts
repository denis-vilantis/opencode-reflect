import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { BatchParser } from "../../src/parsing/batch-parser";
import type { SessionFile } from "../../src/parsing/session-discovery";
import { writeFile, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("BatchParser", () => {
  let parser: BatchParser;
  let testDir: string;

  beforeEach(async () => {
    parser = new BatchParser();
    testDir = join(tmpdir(), `opencode-reflect-test-${Date.now()}`);
    await mkdir(testDir, { recursive: true });
  });

  afterEach(async () => {
    try {
      await rm(testDir, { recursive: true, force: true });
    } catch {}
  });

  async function createTestSession(filename: string, content: string[]): Promise<SessionFile> {
    const filePath = join(testDir, filename);
    const lines = content.map(text => JSON.stringify({
      type: "message",
      info: { id: `msg_${Math.random()}`, timestamp: Date.now(), role: "user" },
      parts: [{ type: "text", text }],
    }));
    
    await writeFile(filePath, lines.join("\n"));

    return {
      sessionId: filename.replace(/\.jsonl$/, ""),
      projectHash: "test-project",
      filePath,
      lastModified: Date.now(),
      size: lines.join("\n").length,
    };
  }

  describe("parse", () => {
    it("processes multiple sessions", async () => {
      const session1 = await createTestSession("session1.jsonl", ["Remember: use strict mode"]);
      const session2 = await createTestSession("session2.jsonl", ["Don't use any types"]);

      const entries = await parser.parse([session1, session2]);

      expect(entries.length).toBeGreaterThan(0);
    });

    it("reports progress", async () => {
      const sessions = [
        await createTestSession("s1.jsonl", ["Remember: pattern 1"]),
        await createTestSession("s2.jsonl", ["Remember: pattern 2"]),
        await createTestSession("s3.jsonl", ["Remember: pattern 3"]),
      ];

      const progress: number[] = [];

      await parser.parse(sessions, {
        onProgress: (current, total) => {
          progress.push(current);
          expect(total).toBe(3);
        },
      });

      expect(progress).toEqual([1, 2, 3]);
    });

    it("handles parse errors gracefully", async () => {
      const session1 = await createTestSession("session1.jsonl", ["Remember: valid"]);
      const session2: SessionFile = {
        sessionId: "invalid",
        projectHash: "test",
        filePath: "/nonexistent/file.jsonl",
      lastModified: Date.now(),
        size: 0,
      };
      const session3 = await createTestSession("session3.jsonl", ["Remember: also valid"]);

      const errors: string[] = [];

      const entries = await parser.parse([session1, session2, session3], {
        onError: (sessionId) => {
          errors.push(sessionId);
        },
      });

      expect(entries.length).toBeGreaterThanOrEqual(1);
      expect(errors).toContain("invalid");
    });

    it("uses concurrency limit", async () => {
      const sessions = await Promise.all(
        Array.from({ length: 25 }, (_, i) =>
          createTestSession(`session${i}.jsonl`, [`Remember: test ${i}`])
        )
      );

      const start = Date.now();
      await parser.parse(sessions, { concurrency: 5 });
      const duration = Date.now() - start;

      expect(duration).toBeLessThan(5000);
    });

    it("aggregates entries from all sessions", async () => {
      const sessions = await Promise.all([
        createTestSession("s1.jsonl", ["Remember: use strict mode"]),
        createTestSession("s2.jsonl", ["Remember: prefer const over let"]),
        createTestSession("s3.jsonl", ["Remember: no any types"]),
      ]);

      const entries = await parser.parse(sessions);

      expect(entries.length).toBeGreaterThanOrEqual(3);
    });

    it("skips sessions with no patterns", async () => {
      const sessions = await Promise.all([
        createTestSession("s1.jsonl", ["Remember: pattern"]),
        createTestSession("s2.jsonl", ["Just regular text"]),
        createTestSession("s3.jsonl", ["More regular text"]),
      ]);

      const entries = await parser.parse(sessions);

      expect(entries.length).toBeGreaterThanOrEqual(1);
      expect(entries.length).toBeLessThan(3);
    });

    it("includes session metadata in entries", async () => {
      const session = await createTestSession("session.jsonl", ["Remember: test"]);

      const entries = await parser.parse([session]);

      expect(entries.length).toBeGreaterThan(0);
      expect(entries[0].sessionId).toBe("session");
      expect(entries[0].timestamp).toBeTruthy();
      expect(entries[0].id).toBeTruthy();
    });

    it("handles empty session list", async () => {
      const entries = await parser.parse([]);
      expect(entries).toEqual([]);
    });

    it("processes sessions with multiple messages individually", async () => {
      const session = await createTestSession("session.jsonl", [
        "Remember: first pattern",
        "Some text",
        "Remember: second pattern",
      ]);

      const entries = await parser.parse([session]);

      // Each message with a pattern becomes a separate entry
      expect(entries.length).toBe(2);
      expect(entries[0].text).toContain("first pattern");
      expect(entries[1].text).toContain("second pattern");
    });

    it("includes projectPath and sentiment in entries", async () => {
      const session = await createTestSession("session.jsonl", [
        "Remember: use strict mode",
      ]);

      const entries = await parser.parse([session]);

      expect(entries.length).toBeGreaterThan(0);
      expect(entries[0]).toHaveProperty("projectPath");
      expect(entries[0]).toHaveProperty("sentiment");
      expect(entries[0].sentiment).toBe("correction");
    });

    it("sets sentiment to positive for positive patterns", async () => {
      const session = await createTestSession("session.jsonl", [
        "That's correct, great approach",
      ]);

      const entries = await parser.parse([session]);

      if (entries.length > 0) {
        expect(entries[0].sentiment).toBe("positive");
      }
    });
  });

  describe("shouldIncludeMessage filtering", () => {
    it("skips XML-tagged messages even when they contain correction patterns", async () => {
      // "in this project" would match detectPatterns, but shouldIncludeMessage blocks XML content
      const session = await createTestSession("session.jsonl", [
        "<system-reminder>always use mkIf in this project</system-reminder>",
      ]);

      const entries = await parser.parse([session]);

      expect(entries.length).toBe(0);
    });

    it("skips JSON-like messages even when they contain correction patterns", async () => {
      // starts with { — blocked by shouldIncludeMessage
      const session = await createTestSession("session.jsonl", [
        '{"role": "user", "content": "always use snake_case in this project"}',
      ]);

      const entries = await parser.parse([session]);

      expect(entries.length).toBe(0);
    });

    it("captures valid correction when mixed with filtered messages", async () => {
      const session = await createTestSession("session.jsonl", [
        "<system-reminder>always use mkIf in this project</system-reminder>",
        "remember: always use snake_case for variables",
      ]);

      const entries = await parser.parse([session]);

      expect(entries.length).toBe(1);
      expect(entries[0].text).toContain("snake_case");
    });
  });
});
