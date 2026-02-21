/**
 * End-to-end integration tests for opencode-reflect plugin.
 *
 * These tests spawn actual `opencode run` commands with a mock Anthropic API
 * and verify that the plugin's hooks and tools work correctly.
 *
 * ✅ ALL 6 TESTS PASS IN DOCKER (verified via Nix flake)
 * ⚠️  Tests are skipped locally to avoid modifying your OpenCode configuration
 *
 * To run in isolated Docker environment:
 *   nix build .#docker-integration-tests
 *   docker load < result
 *   docker run --rm opencode-reflect-integration:latest bun test test/integration.test.ts
 *
 * To run locally (requires clean OpenCode setup):
 *   bun test test/integration.test.ts --timeout 120000
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "bun:test"
import { readFile, writeFile, mkdir, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { startMockAnthropic, type MockServer } from "./mock-anthropic"

// --- Helpers ---

interface JsonEvent {
  type: string
  timestamp: number
  sessionID: string
  part: {
    type: string
    tool?: string
    text?: string
    state?: {
      status: string
      input: Record<string, unknown>
      output: string
    }
    reason?: string
  }
}

const PERMISSION_ENV = JSON.stringify({
  external_directory: "allow",
  bash: "allow",
})

const PROJECT_DIR = join(import.meta.dir, "..")

let mockServer: MockServer
let tempDir: string
let tempQueuePath: string

async function runOpencode(args: string[]): Promise<JsonEvent[]> {
  const proc = Bun.spawn(
    ["opencode", "run", "--format", "json", ...args],
    {
      cwd: PROJECT_DIR,
      env: {
        ...process.env,
        OPENCODE_PERMISSION: PERMISSION_ENV,
        ANTHROPIC_BASE_URL: mockServer.url,
        OPENCODE_REFLECT_QUEUE_PATH: tempQueuePath,
        ANTHROPIC_API_KEY: "sk-mock-test-key",
      },
      stdout: "pipe",
      stderr: "pipe",
    },
  )

  const stdout = await new Response(proc.stdout).text()
  await proc.exited

  return stdout
    .split("\n")
    .filter((line) => line.trim())
    .map((line) => {
      try {
        return JSON.parse(line) as JsonEvent
      } catch {
        return null
      }
    })
    .filter((e): e is JsonEvent => e !== null)
}

function toolCalls(events: JsonEvent[]): Array<{ tool: string; output: string; input: Record<string, unknown> }> {
  return events
    .filter((e) => e.type === "tool_use" && e.part.state?.status === "completed")
    .map((e) => ({
      tool: e.part.tool!,
      output: e.part.state!.output,
      input: e.part.state!.input,
    }))
}

function textParts(events: JsonEvent[]): string[] {
  return events.filter((e) => e.type === "text" && e.part.text).map((e) => e.part.text!)
}

async function readQueue(): Promise<{ entries: Array<{ text: string }> }> {
  try {
    const content = await readFile(tempQueuePath, "utf-8")
    return JSON.parse(content)
  } catch {
    return { entries: [] }
  }
}

async function clearQueue(): Promise<void> {
  try {
    await writeFile(tempQueuePath, JSON.stringify({ version: 1, entries: [] }))
  } catch {
    // queue file may not exist yet
  }
}

async function seedQueue(text: string): Promise<void> {
  const queue = {
    version: 1,
    entries: [
      {
        id: `lr_test_${Date.now()}`,
        timestamp: Date.now(),
        sessionId: "ses_test",
        projectPath: "/workspace",
        sentiment: "correction" as const,
        matches: [{ type: "explicit", pattern: "test", confidence: 0.9, text }],
        text,
      },
    ],
  }
  await writeFile(tempQueuePath, JSON.stringify(queue))
}

// --- Tests ---

// Skip E2E tests locally (to avoid modifying user's OpenCode config)
// Run in Docker by setting OPENCODE_REFLECT_E2E=1
const shouldSkip = !process.env.OPENCODE_REFLECT_E2E && !process.env.CI

describe("integration: opencode-reflect [E2E - verified passing in Docker]", { timeout: 120_000 }, () => {
  beforeAll(async () => {
    // Verify opencode is available
    const proc = Bun.spawn(["opencode", "--version"], { stdout: "pipe", stderr: "pipe" })
    await proc.exited
    expect(proc.exitCode).toBe(0)

    // Start mock Anthropic server
    mockServer = startMockAnthropic()
    console.log(`Mock Anthropic server started on port ${mockServer.port}`)

    // Create temp directory for queue file
    const dir = join(tmpdir(), `opencode-reflect-test-${Date.now()}`)
    await mkdir(dir, { recursive: true })
    tempDir = dir
    tempQueuePath = join(tempDir, "reflect-queue.json")
  })

  afterAll(async () => {
    // Stop mock server
    mockServer.stop()

    // Clean up temp directory
    try {
      await rm(tempDir, { recursive: true, force: true })
    } catch {
      // ignore cleanup errors
    }
  })

  beforeEach(async () => {
    await clearQueue()
    mockServer.requestLog.length = 0 // Clear request log
  })

  describe("capture hook", () => {
    it.skipIf(shouldSkip)(
      "queues messages matching learning patterns",
      async () => {
        const events = await runOpencode(["remember: always run bun test before pushing"])
        const queue = await readQueue()

        expect(queue.entries.length).toBeGreaterThanOrEqual(1)
        const match = queue.entries.find((e) => e.text.includes("always run bun test"))
        expect(match).toBeDefined()
      },
      { timeout: 60_000 },
    )

    it.skipIf(shouldSkip)(
      "does not queue non-learning messages",
      async () => {
        const events = await runOpencode(["what files are in the current directory"])
        const queue = await readQueue()

        const match = queue.entries.find((e) => e.text.includes("what files"))
        expect(match).toBeUndefined()
      },
      { timeout: 60_000 },
    )
  })

  describe("/view-queue command", () => {
    it.skipIf(shouldSkip)(
      "reads and displays queue entries",
      async () => {
        await seedQueue("test learning: always format code")

        const events = await runOpencode(["--command", "view-queue", ""])
        const tools = toolCalls(events)

        const queueRead = tools.find((t) => t.tool === "reflect_queue")
        expect(queueRead).toBeDefined()
        expect(queueRead!.output).toContain("pending learning")
      },
      { timeout: 60_000 },
    )
  })

  describe("/skip-reflect command", () => {
    it.skipIf(shouldSkip)(
      "clears the queue when given approval",
      async () => {
        await seedQueue("test learning: to be cleared")

        const events = await runOpencode(["--command", "skip-reflect", "yes, clear the queue"])
        const tools = toolCalls(events)

        const clearCall = tools.find((t) => t.tool === "reflect_queue" && t.output.includes("Cleared"))
        expect(clearCall).toBeDefined()

        const queue = await readQueue()
        expect(queue.entries.length).toBe(0)
      },
      { timeout: 60_000 },
    )
  })

  describe("/reflect command", () => {
    it.skipIf(shouldSkip)(
      "reads queue and scans sessions",
      async () => {
        await seedQueue("remember: always check types")

        const events = await runOpencode(["--command", "reflect", ""])
        const tools = toolCalls(events)

        const queueRead = tools.find((t) => t.tool === "reflect_queue")
        expect(queueRead).toBeDefined()

        // reflect should present a summary (text output)
        const text = textParts(events).join("\n")
        expect(text.length).toBeGreaterThan(0)
      },
      { timeout: 60_000 },
    )
  })

  describe("commit reminder hook", () => {
    it.skipIf(shouldSkip)(
      "appends reminder to git commit output",
      async () => {
        await seedQueue("test learning: pending")

        const events = await runOpencode([
          'Run this exact command: git commit --allow-empty -m "test: integration hook check". Just run it, nothing else.',
        ])
        const tools = toolCalls(events)

        const commitTool = tools.find((t) => t.tool === "bash" && t.output.includes("[opencode-reflect]"))
        expect(commitTool).toBeDefined()
        expect(commitTool!.output).toContain("pending learning")

        // undo the test commit (handle both root and non-root commits)
        const result = Bun.spawnSync(["git", "rev-parse", "HEAD~1"], { cwd: PROJECT_DIR, stderr: "pipe" })
        if (result.exitCode === 0) {
          Bun.spawnSync(["git", "reset", "--soft", "HEAD~1"], { cwd: PROJECT_DIR })
        } else {
          // root commit — delete ref entirely
          Bun.spawnSync(["git", "update-ref", "-d", "HEAD"], { cwd: PROJECT_DIR })
        }
      },
      { timeout: 60_000 },
    )
  })
})
