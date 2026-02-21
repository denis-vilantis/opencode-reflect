import { describe, it, expect, beforeEach, afterEach } from "bun:test";
import { SessionDiscovery, parseDateRange } from "../../src/parsing/session-discovery";
import { writeFile, mkdir, rm, utimes } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

describe("SessionDiscovery", () => {
  let discovery: SessionDiscovery;
  let testDir: string;

  beforeEach(async () => {
    testDir = join(tmpdir(), `opencode-reflect-test-${Date.now()}`);
    await mkdir(testDir, { recursive: true });
    discovery = new SessionDiscovery(testDir);
  });

  afterEach(async () => {
    try {
      await rm(testDir, { recursive: true, force: true });
    } catch {}
  });

  describe("find", () => {
    it("finds all sessions", async () => {
      const projectDir = join(testDir, "project1");
      await mkdir(projectDir, { recursive: true });
      await writeFile(join(projectDir, "session1.jsonl"), "{}");
      await writeFile(join(projectDir, "session2.jsonl"), "{}");

      const sessions = await discovery.find();

      expect(sessions.length).toBe(2);
      expect(sessions[0].sessionId).toBe("session1");
      expect(sessions[1].sessionId).toBe("session2");
    });

    it("finds sessions across multiple projects", async () => {
      const project1 = join(testDir, "project1");
      const project2 = join(testDir, "project2");
      await mkdir(project1, { recursive: true });
      await mkdir(project2, { recursive: true });
      await writeFile(join(project1, "session1.jsonl"), "{}");
      await writeFile(join(project2, "session2.jsonl"), "{}");

      const sessions = await discovery.find();

      expect(sessions.length).toBe(2);
      const projectHashes = new Set(sessions.map(s => s.projectHash));
      expect(projectHashes.size).toBe(2);
    });

    it("filters by project hash", async () => {
      const project1 = join(testDir, "project1");
      const project2 = join(testDir, "project2");
      await mkdir(project1, { recursive: true });
      await mkdir(project2, { recursive: true });
      await writeFile(join(project1, "session1.jsonl"), "{}");
      await writeFile(join(project2, "session2.jsonl"), "{}");

      const sessions = await discovery.find({ projectHash: "project1" });

      expect(sessions.length).toBe(1);
      expect(sessions[0].projectHash).toBe("project1");
    });

    it("filters by date range (since)", async () => {
      const projectDir = join(testDir, "project1");
      await mkdir(projectDir, { recursive: true });

      const oldFile = join(projectDir, "old.jsonl");
      const newFile = join(projectDir, "new.jsonl");
      
      await writeFile(oldFile, "{}");
      await writeFile(newFile, "{}");

      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

      await utimes(oldFile, sevenDaysAgo, sevenDaysAgo);
      await utimes(newFile, twoDaysAgo, twoDaysAgo);

      const sessions = await discovery.find({ since: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) });

      expect(sessions.length).toBe(1);
      expect(sessions[0].sessionId).toBe("new");
    });

    it("filters by date range (until)", async () => {
      const projectDir = join(testDir, "project1");
      await mkdir(projectDir, { recursive: true });

      const oldFile = join(projectDir, "old.jsonl");
      const newFile = join(projectDir, "new.jsonl");
      
      await writeFile(oldFile, "{}");
      await writeFile(newFile, "{}");

      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const twoDaysAgo = new Date(Date.now() - 2 * 24 * 60 * 60 * 1000);

      await utimes(oldFile, sevenDaysAgo, sevenDaysAgo);
      await utimes(newFile, twoDaysAgo, twoDaysAgo);

      const sessions = await discovery.find({ until: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) });

      expect(sessions.length).toBe(1);
      expect(sessions[0].sessionId).toBe("old");
    });

    it("sorts by last modified time (oldest first)", async () => {
      const projectDir = join(testDir, "project1");
      await mkdir(projectDir, { recursive: true });

      const file1 = join(projectDir, "session1.jsonl");
      const file2 = join(projectDir, "session2.jsonl");
      const file3 = join(projectDir, "session3.jsonl");
      
      await writeFile(file1, "{}");
      await writeFile(file2, "{}");
      await writeFile(file3, "{}");

      const time1 = new Date(Date.now() - 10 * 24 * 60 * 60 * 1000);
      const time2 = new Date(Date.now() - 5 * 24 * 60 * 60 * 1000);
      const time3 = new Date(Date.now() - 1 * 24 * 60 * 60 * 1000);

      await utimes(file1, time1, time1);
      await utimes(file2, time2, time2);
      await utimes(file3, time3, time3);

      const sessions = await discovery.find();

      expect(sessions.length).toBe(3);
      expect(sessions[0].sessionId).toBe("session1");
      expect(sessions[1].sessionId).toBe("session2");
      expect(sessions[2].sessionId).toBe("session3");
      
      for (let i = 1; i < sessions.length; i++) {
        expect(sessions[i].lastModified).toBeGreaterThanOrEqual(sessions[i-1].lastModified);
      }
    });

    it("includes file metadata", async () => {
      const projectDir = join(testDir, "project1");
      await mkdir(projectDir, { recursive: true });
      await writeFile(join(projectDir, "session1.jsonl"), "test content");

      const sessions = await discovery.find();

      expect(sessions.length).toBe(1);
      expect(sessions[0].filePath).toBe(join(projectDir, "session1.jsonl"));
      expect(sessions[0].size).toBeGreaterThan(0);
      expect(sessions[0].lastModified).toBeGreaterThan(0);
    });

    it("handles missing session directory", async () => {
      const nonExistent = join(tmpdir(), "nonexistent-dir");
      const discovery2 = new SessionDiscovery(nonExistent);

      const sessions = await discovery2.find();

      expect(sessions).toEqual([]);
    });

    it("skips non-jsonl files", async () => {
      const projectDir = join(testDir, "project1");
      await mkdir(projectDir, { recursive: true });
      await writeFile(join(projectDir, "session1.jsonl"), "{}");
      await writeFile(join(projectDir, "README.md"), "# README");
      await writeFile(join(projectDir, "data.json"), "{}");

      const sessions = await discovery.find();

      expect(sessions.length).toBe(1);
      expect(sessions[0].sessionId).toBe("session1");
    });

    it("handles corrupted project directories gracefully", async () => {
      const projectDir = join(testDir, "project1");
      await mkdir(projectDir, { recursive: true });
      await writeFile(join(projectDir, "session1.jsonl"), "{}");
      
      await writeFile(join(testDir, "not-a-dir"), "file content");

      const sessions = await discovery.find();

      expect(sessions.length).toBe(1);
    });
  });
});

describe("parseDateRange", () => {
  it("converts scanHistory to date range", () => {
    const range = parseDateRange({ scanHistory: 7 });
    
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const now = new Date();

    expect(range.since.getDate()).toBe(sevenDaysAgo.getDate());
    expect(range.until.getDate()).toBe(now.getDate());
  });

  it("supports absolute since date (string)", () => {
    const range = parseDateRange({ since: "2024-01-01" });
    
    expect(range.since).toEqual(new Date("2024-01-01"));
  });

  it("supports absolute until date (string)", () => {
    const range = parseDateRange({ until: "2024-12-31" });
    
    expect(range.until).toEqual(new Date("2024-12-31"));
  });

  it("supports Date objects", () => {
    const since = new Date("2024-01-01");
    const until = new Date("2024-12-31");
    
    const range = parseDateRange({ since, until });
    
    expect(range.since).toEqual(since);
    expect(range.until).toEqual(until);
  });

  it("throws error for invalid date format", () => {
    expect(() => parseDateRange({ since: "invalid" })).toThrow("Invalid date format");
  });

  it("defaults to epoch for since if not provided", () => {
    const range = parseDateRange({});
    
    expect(range.since.getTime()).toBe(0);
  });

  it("defaults to now for until if not provided", () => {
    const range = parseDateRange({});
    const now = new Date();
    
    expect(Math.abs(range.until.getTime() - now.getTime())).toBeLessThan(1000);
  });
});
