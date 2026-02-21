import { describe, test, expect, beforeEach, afterEach } from "bun:test"
import { appendToQueue, readQueue, setQueueFile } from "../../src/storage/queue"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"

describe("Queue Concurrency", () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "queue-concurrent-"))
    setQueueFile(join(tempDir, "queue.json"))
  })

  afterEach(async () => {
    setQueueFile(undefined)
    await rm(tempDir, { recursive: true, force: true })
  })

  test("concurrent adds don't corrupt queue", async () => {
    const promises = Array.from({ length: 10 }, (_, i) =>
      appendToQueue(
        `session-${i}`,
        "/test",
        `learning ${i}`,
        [{ type: "explicit", pattern: "p", confidence: 0.9, strength: "strong", text: `learning ${i}` }]
      )
    )

    await Promise.all(promises)

    const queue = await readQueue()
    expect(queue.entries.length).toBe(10)

    const ids = new Set(queue.entries.map(e => e.id))
    expect(ids.size).toBe(10)
  })

  test("concurrent reads during write don't fail", async () => {
    await appendToQueue("s1", "/test", "learning 1", [
      { type: "explicit", pattern: "p", confidence: 0.9, strength: "strong", text: "learning 1" }
    ])

    const writePromise = appendToQueue("s2", "/test", "learning 2", [
      { type: "explicit", pattern: "p", confidence: 0.9, strength: "strong", text: "learning 2" }
    ])

    const readPromises = Array.from({ length: 5 }, () => readQueue())

    await Promise.all([writePromise, ...readPromises])

    const finalQueue = await readQueue()
    expect(finalQueue.entries.length).toBe(2)
  })

  test("many concurrent writes maintain data integrity", async () => {
    const promises = Array.from({ length: 50 }, (_, i) =>
      appendToQueue(
        `s${i}`,
        `/test-${i}`,
        `text ${i}`,
        [{ type: i % 2 === 0 ? "explicit" : "correction", pattern: "p", confidence: 0.8, strength: "medium", text: `text ${i}` }]
      )
    )

    await Promise.all(promises)

    const queue = await readQueue()
    expect(queue.entries.length).toBe(50)

    const uniqueTexts = new Set(queue.entries.map(e => e.text))
    expect(uniqueTexts.size).toBe(50)

    const uniqueIds = new Set(queue.entries.map(e => e.id))
    expect(uniqueIds.size).toBe(50)
  })
})
