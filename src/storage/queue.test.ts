import { describe, it, expect, beforeEach, afterEach } from "bun:test"
import { readQueue, appendToQueue, clearQueue, queueSize, setQueueFile } from "./queue"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"

describe("queue operations", () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "reflect-queue-test-"))
    setQueueFile(join(tempDir, "reflect-queue.json"))
  })

  afterEach(async () => {
    setQueueFile(undefined)
    await rm(tempDir, { recursive: true, force: true })
  })

  describe("readQueue", () => {
    it("returns empty queue when file doesn't exist", async () => {
      const queue = await readQueue()
      expect(queue.version).toBe(1)
      expect(queue.entries).toEqual([])
    })

    it("returns empty queue when file contains corrupt JSON", async () => {
      await writeFile(join(tempDir, "reflect-queue.json"), "{ invalid json }")
      const queue = await readQueue()
      expect(queue.version).toBe(1)
      expect(queue.entries).toEqual([])
    })

    it("does not throw when file is corrupt", async () => {
      await writeFile(join(tempDir, "reflect-queue.json"), "not json at all !!!")
      await expect(readQueue()).resolves.toBeDefined()
    })

    it("returns empty queue when file contains a JSON array instead of object", async () => {
      await writeFile(join(tempDir, "reflect-queue.json"), "[]")
      const queue = await readQueue()
      expect(queue.version).toBe(1)
      expect(queue.entries).toEqual([])
    })

    it("returns empty queue when entries field is missing", async () => {
      await writeFile(join(tempDir, "reflect-queue.json"), JSON.stringify({ version: 1 }))
      const queue = await readQueue()
      expect(queue.version).toBe(1)
      expect(queue.entries).toEqual([])
    })

    it("allows appendToQueue to succeed after reading structurally invalid file", async () => {
      await writeFile(join(tempDir, "reflect-queue.json"), "[]")
      await expect(
        appendToQueue("s1", "/test", "remember: test", [
          { type: "explicit", pattern: "remember:", confidence: 0.9, strength: "strong", text: "remember: test" },
        ])
      ).resolves.toBeDefined()
      const queue = await readQueue()
      expect(queue.entries.length).toBe(1)
    })
  })

  describe("appendToQueue", () => {
    it("appends an entry to empty queue", async () => {
      const entry = await appendToQueue("session-1", "/test/project", "remember: use snake_case", [
        { type: "explicit", pattern: "remember:", confidence: 0.90, strength: "strong", text: "remember: use snake_case" },
      ])

      expect(entry.id).toMatch(/^lr_/)
      expect(entry.sessionId).toBe("session-1")
      expect(entry.projectPath).toBe("/test/project")
      expect(entry.sentiment).toBe("correction")
      expect(entry.text).toBe("remember: use snake_case")
      expect(entry.matches.length).toBe(1)

      const queue = await readQueue()
      expect(queue.entries.length).toBe(1)
      expect(queue.entries[0].id).toBe(entry.id)
    })

    it("appends multiple entries preserving order", async () => {
      await appendToQueue("s1", "/test/project", "first learning", [
        { type: "explicit", pattern: "test", confidence: 0.8, strength: "strong", text: "first learning" },
      ])
      await appendToQueue("s2", "/test/project", "second learning", [
        { type: "correction", pattern: "test", confidence: 0.7, strength: "strong", text: "second learning" },
      ])

      const queue = await readQueue()
      expect(queue.entries.length).toBe(2)
      expect(queue.entries[0].text).toBe("first learning")
      expect(queue.entries[1].text).toBe("second learning")
    })
  })

  describe("clearQueue", () => {
    it("clears all entries and returns count", async () => {
      await appendToQueue("s1", "/test/project", "text1", [
        { type: "explicit", pattern: "p", confidence: 0.8, strength: "strong", text: "text1" },
      ])
      await appendToQueue("s2", "/test/project", "text2", [
        { type: "explicit", pattern: "p", confidence: 0.8, strength: "strong", text: "text2" },
      ])

      const cleared = await clearQueue()
      expect(cleared).toBe(2)

      const queue = await readQueue()
      expect(queue.entries.length).toBe(0)
    })

    it("returns 0 when queue is already empty", async () => {
      const cleared = await clearQueue()
      expect(cleared).toBe(0)
    })
  })

  describe("queueSize", () => {
    it("returns 0 for empty queue", async () => {
      const size = await queueSize()
      expect(size).toBe(0)
    })

    it("returns correct count after appending", async () => {
      await appendToQueue("s1", "/test/project", "text", [
        { type: "explicit", pattern: "p", confidence: 0.8, strength: "strong", text: "text" },
      ])

      const size = await queueSize()
      expect(size).toBe(1)
    })
  })
})

describe("project-scoped queue operations", () => {
  let tempDir: string

  const PROJ_A = "/home/user/project-a"
  const PROJ_B = "/home/user/project-b"

  const matchA = { type: "explicit", pattern: "remember:", confidence: 0.9, strength: "strong", text: "use snake_case" }
  const matchB = { type: "correction", pattern: "actually:", confidence: 0.85, strength: "medium", text: "use tabs" }
  const matchAgnostic = { type: "positive", pattern: "great:", confidence: 0.8, strength: "weak", text: "nice" }

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "reflect-queue-scoped-test-"))
    setQueueFile(join(tempDir, "reflect-queue.json"))
  })

  afterEach(async () => {
    setQueueFile(undefined)
    await rm(tempDir, { recursive: true, force: true })
  })

  // helpers

  async function seed() {
    await appendToQueue("s1", PROJ_A, "use snake_case", [matchA])
    await appendToQueue("s2", PROJ_B, "use tabs", [matchB])
    await appendToQueue("s3", "", "agnostic learning", [matchAgnostic])
  }

  // readQueue

  describe("readQueue with projectPath", () => {
    it("returns full queue when no projectPath is passed", async () => {
      await seed()
      const queue = await readQueue()
      expect(queue.entries.length).toBe(3)
    })

    it("returns only entries for the given project", async () => {
      await seed()
      const queue = await readQueue(PROJ_A)
      expect(queue.entries.length).toBe(2) // proj-a entry + agnostic
      expect(queue.entries.every(e => e.projectPath === PROJ_A || e.projectPath === "")).toBe(true)
    })

    it("includes agnostic entries (empty projectPath) in project view", async () => {
      await seed()
      const queue = await readQueue(PROJ_A)
      const agnostic = queue.entries.find(e => e.projectPath === "")
      expect(agnostic).toBeDefined()
      expect(agnostic!.text).toBe("agnostic learning")
    })

    it("excludes entries from a different project", async () => {
      await seed()
      const queue = await readQueue(PROJ_A)
      const fromB = queue.entries.find(e => e.projectPath === PROJ_B)
      expect(fromB).toBeUndefined()
    })

    it("returns only agnostic entries when project has no own entries", async () => {
      await seed()
      const queue = await readQueue("/home/user/unknown-project")
      expect(queue.entries.length).toBe(1)
      expect(queue.entries[0].projectPath).toBe("")
    })

    it("returns empty entries array when queue is empty", async () => {
      const queue = await readQueue(PROJ_A)
      expect(queue.entries).toEqual([])
    })
  })

  // clearQueue

  describe("clearQueue with projectPath", () => {
    it("removes only entries matching the project path", async () => {
      await seed()
      const removed = await clearQueue(PROJ_A)
      expect(removed).toBe(1) // only the proj-a entry
      const queue = await readQueue()
      expect(queue.entries.length).toBe(2) // proj-b + agnostic remain
    })

    it("preserves entries from other projects", async () => {
      await seed()
      await clearQueue(PROJ_A)
      const queue = await readQueue()
      const fromB = queue.entries.find(e => e.projectPath === PROJ_B)
      expect(fromB).toBeDefined()
    })

    it("preserves project-agnostic entries", async () => {
      await seed()
      await clearQueue(PROJ_A)
      const queue = await readQueue()
      const agnostic = queue.entries.find(e => e.projectPath === "")
      expect(agnostic).toBeDefined()
    })

    it("returns 0 when no entries match the project path", async () => {
      await seed()
      const removed = await clearQueue("/home/user/unknown-project")
      expect(removed).toBe(0)
      const queue = await readQueue()
      expect(queue.entries.length).toBe(3) // nothing changed
    })

    it("clears entire queue when no projectPath is passed", async () => {
      await seed()
      const removed = await clearQueue()
      expect(removed).toBe(3)
      const queue = await readQueue()
      expect(queue.entries.length).toBe(0)
    })

    it("returns 0 on empty queue", async () => {
      const removed = await clearQueue(PROJ_A)
      expect(removed).toBe(0)
    })
  })

  // queueSize

  describe("queueSize with projectPath", () => {
    it("returns total count when no projectPath is passed", async () => {
      await seed()
      expect(await queueSize()).toBe(3)
    })

    it("counts matching entries plus agnostic entries", async () => {
      await seed()
      // proj-a (1) + agnostic (1) = 2
      expect(await queueSize(PROJ_A)).toBe(2)
    })

    it("returns 1 for a project with no own entries (only agnostic)", async () => {
      await seed()
      expect(await queueSize("/home/user/unknown-project")).toBe(1)
    })

    it("returns 0 when queue is empty", async () => {
      expect(await queueSize(PROJ_A)).toBe(0)
    })
  })
})
