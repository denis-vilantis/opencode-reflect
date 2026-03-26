import { describe, it, expect, beforeEach, afterEach } from "bun:test"
import { getGitStatus, hasUncommittedChanges } from "./git"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"

describe("git utilities", () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "reflect-git-test-"))
  })

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true })
  })

  async function gitInit(cwd: string) {
    const proc = Bun.spawn({
      cmd: ["git", "init"],
      cwd,
      stdout: "inherit",
      stderr: "inherit",
    })
    const exitCode = await proc.exited
    if (exitCode !== 0) {
      throw new Error(`git init failed with exit code ${exitCode}`)
    }
  }

  async function gitAdd(cwd: string, file: string) {
    const proc = Bun.spawn({
      cmd: ["git", "add", file],
      cwd,
      stdout: "inherit",
      stderr: "inherit",
    })
    const exitCode = await proc.exited
    if (exitCode !== 0) {
      throw new Error(`git add failed with exit code ${exitCode}`)
    }
  }

  describe("getGitStatus", () => {
    it("returns isRepo:false outside git repo", async () => {
      const result = await getGitStatus(tempDir)
      expect(result).toEqual({
        isRepo: false,
        isDirty: false,
        staged: 0,
        modified: 0,
        untracked: 0,
      })
    })

    it("detects clean repo", async () => {
      await gitInit(tempDir)
      const result = await getGitStatus(tempDir)
      expect(result).toEqual({
        isRepo: true,
        isDirty: false,
        staged: 0,
        modified: 0,
        untracked: 0,
      })
    })

    it("detects dirty repo with modified file", async () => {
      await gitInit(tempDir)
      await writeFile(join(tempDir, "test.txt"), "hello")
      const result = await getGitStatus(tempDir)
      expect(result).toEqual({
        isRepo: true,
        isDirty: true,
        staged: 0,
        modified: 0,
        untracked: 1,
      })
    })

    it("detects staged file", async () => {
      await gitInit(tempDir)
      await writeFile(join(tempDir, "staged.txt"), "staged content")
      await gitAdd(tempDir, "staged.txt")
      const result = await getGitStatus(tempDir)
      expect(result).toEqual({
        isRepo: true,
        isDirty: true,
        staged: 1,
        modified: 0,
        untracked: 0,
      })
    })

    it("detects untracked file", async () => {
      await gitInit(tempDir)
      await writeFile(join(tempDir, "untracked.txt"), "untracked content")
      const result = await getGitStatus(tempDir)
      expect(result).toEqual({
        isRepo: true,
        isDirty: true,
        staged: 0,
        modified: 0,
        untracked: 1,
      })
    })

    it("handles mixed state", async () => {
      await gitInit(tempDir)

      // Create and stage first file
      await writeFile(join(tempDir, "staged.txt"), "staged content")
      await gitAdd(tempDir, "staged.txt")

      // Create second file (untracked)
      await writeFile(join(tempDir, "untracked.txt"), "untracked content")

      const result = await getGitStatus(tempDir)
      expect(result).toEqual({
        isRepo: true,
        isDirty: true,
        staged: 1,
        modified: 0,
        untracked: 1,
      })
    })

    it("detects modified staged file", async () => {
      await gitInit(tempDir)

      // Create and stage a file
      await writeFile(join(tempDir, "modified.txt"), "original")
      await gitAdd(tempDir, "modified.txt")

      // Modify the file (staged as 'M', worktree as 'M')
      await writeFile(join(tempDir, "modified.txt"), "modified")

      const result = await getGitStatus(tempDir)
      // Both index and worktree show modification
      expect(result.isRepo).toBe(true)
      expect(result.isDirty).toBe(true)
      expect(result.staged).toBe(1)
      expect(result.modified).toBe(1)
      expect(result.untracked).toBe(0)
    })
  })

  describe("hasUncommittedChanges", () => {
    it("returns true for dirty repo", async () => {
      await gitInit(tempDir)
      await writeFile(join(tempDir, "dirty.txt"), "dirty content")
      const result = await hasUncommittedChanges(tempDir)
      expect(result).toBe(true)
    })

    it("returns false for clean repo", async () => {
      await gitInit(tempDir)
      const result = await hasUncommittedChanges(tempDir)
      expect(result).toBe(false)
    })

    it("returns false outside git repo", async () => {
      const result = await hasUncommittedChanges(tempDir)
      expect(result).toBe(false)
    })
  })
})
