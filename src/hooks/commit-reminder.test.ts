import { describe, it, expect, beforeEach, afterEach } from "bun:test"
import { createCommitReminderHook } from "./commit-reminder"
import { appendToQueue, setQueueFile } from "../storage/queue"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"
import type { ReflectContext } from "../index"

describe("createCommitReminderHook", () => {
  let hook: ReturnType<typeof createCommitReminderHook>
  let tempDir: string

  const mockGitStatus = { isRepo: true, isDirty: false, staged: 0, modified: 0, untracked: 0 }

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "reflect-test-"))
    setQueueFile(join(tempDir, "queue.json"))
    const ctx: ReflectContext = { client: {} as any, directory: tempDir }
    hook = createCommitReminderHook(ctx, { getGitStatus: async () => mockGitStatus })
  })

  afterEach(async () => {
    setQueueFile(undefined)
    await rm(tempDir, { recursive: true, force: true })
  })

  const makeInput = (tool: string) => ({
    tool,
    sessionID: "test-session",
    callID: "test-call",
  })

  const makeOutput = (output: string, title = "") => ({
    title,
    output,
    metadata: {} as unknown,
  })

  it("appends reminder when bash tool runs git commit and queue is non-empty", async () => {
    await appendToQueue("s1", tempDir, "remember: test", [
      { type: "explicit", pattern: "p", confidence: 0.9, strength: "strong", text: "remember: test" },
    ])

    const output = makeOutput("[main abc1234] feat: add feature\n 1 file changed", "git commit")

    await hook(makeInput("bash"), output)

    expect(output.output).toContain("[opencode-reflect]")
    expect(output.output).toContain("1 learning(s) queued for this project")
  })

  it("does not append reminder when queue is empty", async () => {
    const output = makeOutput("[main abc1234] feat: add feature", "git commit")
    const originalOutput = output.output

    await hook(makeInput("bash"), output)

    expect(output.output).toBe(originalOutput)
  })

  it("does not trigger for non-bash tools", async () => {
    await appendToQueue("s1", tempDir, "remember: test", [
      { type: "explicit", pattern: "p", confidence: 0.9, strength: "strong", text: "remember: test" },
    ])

    const output = makeOutput("git commit result", "commit")

    await hook(makeInput("edit"), output)

    expect(output.output).not.toContain("[opencode-reflect]")
  })

  it("does not trigger for bash commands unrelated to git commit", async () => {
    await appendToQueue("s1", tempDir, "remember: test", [
      { type: "explicit", pattern: "p", confidence: 0.9, strength: "strong", text: "remember: test" },
    ])

    const output = makeOutput("ls -la\ntotal 42", "list files")

    await hook(makeInput("bash"), output)

    expect(output.output).not.toContain("[opencode-reflect]")
  })

  it("fires via output body fallback when title is undefined but output contains 'git commit'", async () => {
    await appendToQueue("s1", tempDir, "remember: test", [
      { type: "explicit", pattern: "p", confidence: 0.9, strength: "strong", text: "remember: test" },
    ])

    const output = { title: undefined, output: "git commit -m 'feat: stuff'", metadata: {} as unknown }

    await expect(hook(makeInput("bash"), output)).resolves.toBeUndefined()
    expect(output.output).toContain("[opencode-reflect]")
  })

  it("does not fire when title is undefined and output does not contain 'git commit'", async () => {
    await appendToQueue("s1", tempDir, "remember: test", [
      { type: "explicit", pattern: "p", confidence: 0.9, strength: "strong", text: "remember: test" },
    ])

    const output = { title: undefined, output: "echo hello world", metadata: {} as unknown }

    await expect(hook(makeInput("bash"), output)).resolves.toBeUndefined()
    expect(output.output).not.toContain("[opencode-reflect]")
  })

  it("shows correct count with multiple queued entries", async () => {
    await appendToQueue("s1", tempDir, "learning 1", [
      { type: "explicit", pattern: "p", confidence: 0.9, strength: "strong", text: "learning 1" },
    ])
    await appendToQueue("s2", tempDir, "learning 2", [
      { type: "correction", pattern: "p", confidence: 0.7, strength: "strong", text: "learning 2" },
    ])

    const output = makeOutput("git commit -m 'feat: stuff'", "git commit")

    await hook(makeInput("bash"), output)

    expect(output.output).toContain("2 learning(s) queued for this project")
  })
})
