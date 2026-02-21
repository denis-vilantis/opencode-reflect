import { describe, it, expect, beforeEach, afterEach } from "bun:test"
import { createCaptureHook } from "./capture"
import { readQueue, setQueueFile } from "../storage/queue"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import type { ReflectContext } from "../index"

describe("createCaptureHook", () => {
  let testDir: string
  let tempDir: string
  let hook: ReturnType<typeof createCaptureHook>

  beforeEach(async () => {
    testDir = "/test"
    tempDir = await mkdtemp(join(tmpdir(), "reflect-test-"))
    setQueueFile(join(tempDir, "queue.json"))
    hook = createCaptureHook(testDir)
  })

  afterEach(async () => {
    setQueueFile(undefined)
    await rm(tempDir, { recursive: true, force: true })
  })

  const makeInput = (sessionID: string) => ({
    sessionID,
    agent: "test",
    model: { providerID: "test", modelID: "test" },
  })

  const makeOutput = (text: string) => ({
    message: {} as Record<string, unknown>,
    parts: [{ type: "text" as const, text }],
  })

  it("captures messages that match learning patterns", async () => {
    await hook(makeInput("s1"), makeOutput("remember: always use nix fmt after editing"))

    const queue = await readQueue()
    expect(queue.entries.length).toBe(1)
    expect(queue.entries[0].text).toBe("remember: always use nix fmt after editing")
    expect(queue.entries[0].sessionId).toBe("s1")
  })

  it("ignores messages without learning patterns", async () => {
    await hook(makeInput("s1"), makeOutput("let's work on the authentication module"))

    const queue = await readQueue()
    expect(queue.entries.length).toBe(0)
  })

  it("ignores empty messages", async () => {
    await hook(makeInput("s1"), makeOutput(""))

    const queue = await readQueue()
    expect(queue.entries.length).toBe(0)
  })

  it("ignores messages with only non-text parts", async () => {
    const output = {
      message: {} as Record<string, unknown>,
      parts: [{ type: "file" as const, path: "/some/file" }],
    }
    await hook(makeInput("s1"), output)

    const queue = await readQueue()
    expect(queue.entries.length).toBe(0)
  })

  it("captures guardrail corrections", async () => {
    await hook(makeInput("s1"), makeOutput("don't commit unless I explicitly tell you to"))

    const queue = await readQueue()
    expect(queue.entries.length).toBe(1)
    expect(queue.entries[0].matches.some((m) => m.type === "guardrail")).toBe(true)
  })

  it("captures inline corrections", async () => {
    await hook(makeInput("s1"), makeOutput("no, use mkIf not if-then-else"))

    const queue = await readQueue()
    expect(queue.entries.length).toBe(1)
    expect(queue.entries[0].matches.some((m) => m.type === "correction")).toBe(true)
  })

  it("accumulates multiple captures across messages", async () => {
    await hook(makeInput("s1"), makeOutput("remember: always run tests first"))
    await hook(makeInput("s1"), makeOutput("never use as any in this project"))

    const queue = await readQueue()
    expect(queue.entries.length).toBe(2)
  })

  describe("shouldIncludeMessage filtering", () => {
    it("blocks system-reminder XML content", async () => {
      await hook(
        makeInput("s1"),
        makeOutput("<system-reminder>use context7 mcp every time</system-reminder>"),
      )
      const queue = await readQueue()
      expect(queue.entries.length).toBe(0)
    })

    it("blocks task-notification XML content", async () => {
      await hook(
        makeInput("s1"),
        makeOutput("<task-notification>always run tests first</task-notification>"),
      )
      const queue = await readQueue()
      expect(queue.entries.length).toBe(0)
    })

    it("blocks long prompts over MAX_CAPTURE_PROMPT_LENGTH", async () => {
      const longMsg = "always use " + "a".repeat(2100)
      await hook(makeInput("s1"), makeOutput(longMsg))
      const queue = await readQueue()
      expect(queue.entries.length).toBe(0)
    })

    it("allows long prompts with 'remember:' prefix", async () => {
      const longRemember = "remember: " + "a".repeat(2100)
      await hook(makeInput("s1"), makeOutput(longRemember))
      const queue = await readQueue()
      expect(queue.entries.length).toBe(1)
      expect(queue.entries[0].matches[0].pattern).toBe("remember:")
    })

    it("passes short real corrections through both filters", async () => {
      await hook(makeInput("s1"), makeOutput("no, use mkIf not if-then-else"))
      const queue = await readQueue()
      expect(queue.entries.length).toBe(1)
    })

    it("blocks session continuation false positives", async () => {
      await hook(
        makeInput("s1"),
        makeOutput("This session is being continued from a previous conversation"),
      )
      const queue = await readQueue()
      expect(queue.entries.length).toBe(0)
    })
  })
})
