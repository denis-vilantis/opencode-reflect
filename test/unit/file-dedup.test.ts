import { describe, test, expect, beforeEach, afterEach } from "bun:test"
import { isAlreadyInAGENTS } from "../../src/utils/file-dedup"
import { writeFile, mkdir, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"

describe("File Deduplication", () => {
  let testDir: string

  beforeEach(async () => {
    testDir = join(tmpdir(), `file-dedup-test-${Date.now()}`)
    await mkdir(testDir, { recursive: true })
  })

  afterEach(async () => {
    await rm(testDir, { recursive: true, force: true })
  })

  test("detects exact match in AGENTS.md", async () => {
    await writeFile(
      join(testDir, "AGENTS.md"),
      "# Rules\n\nAlways use nix fmt after editing files.\n"
    )

    const result = await isAlreadyInAGENTS("always use nix fmt after editing files", testDir)
    expect(result).toBe(true)
  })

  test("detects fuzzy match with significant overlap", async () => {
    await writeFile(
      join(testDir, "AGENTS.md"),
      "# Rules\n\nNever commit without running tests first.\n"
    )

    const result = await isAlreadyInAGENTS("never commit without running tests", testDir)
    expect(result).toBe(true)
  })

  test("returns false for no match", async () => {
    await writeFile(
      join(testDir, "AGENTS.md"),
      "# Rules\n\nSome unrelated content.\n"
    )

    const result = await isAlreadyInAGENTS("this is completely different text", testDir)
    expect(result).toBe(false)
  })

  test("returns false when AGENTS.md missing", async () => {
    const result = await isAlreadyInAGENTS("any text", testDir)
    expect(result).toBe(false)
  })

  test("supports custom filename", async () => {
    await writeFile(
      join(testDir, "CUSTOM.md"),
      "# Rules\n\nAlways use custom format.\n"
    )

    const result = await isAlreadyInAGENTS("always use custom format", testDir, "CUSTOM.md")
    expect(result).toBe(true)
  })

  test("custom filename does not fall back to AGENTS.md", async () => {
    await writeFile(
      join(testDir, "AGENTS.md"),
      "# Rules\n\nContent in AGENTS.md.\n"
    )

    const result = await isAlreadyInAGENTS("content in agents", testDir, "CUSTOM.md")
    expect(result).toBe(false)
  })

  describe("regex-special characters in words", () => {
    test("dot in word does not false-positive match similar content without literal dot", async () => {
      await writeFile(
        join(testDir, "AGENTS.md"),
        "# Rules\n\nconfigure flakeXnix nixos configuration\n"
      )

      const result = await isAlreadyInAGENTS("configure flake.nix nixos systems", testDir)
      expect(result).toBe(false)
    })

    test("words with regex metacharacters do not throw", async () => {
      await writeFile(
        join(testDir, "AGENTS.md"),
        "# Rules\n\nUnrelated content about something else entirely.\n"
      )

      const result = await isAlreadyInAGENTS(
        "always check array[index] and (module) and flake.nix files",
        testDir
      )
      expect(typeof result).toBe("boolean")
    })

    test("correctly fuzzy-matches when AGENTS.md contains a word with a literal dot", async () => {
      await writeFile(
        join(testDir, "AGENTS.md"),
        "# Rules\n\nconfigure tsconfig.json for typescript development\n"
      )

      const result = await isAlreadyInAGENTS(
        "always configure tsconfig.json typescript settings here",
        testDir
      )
      expect(result).toBe(true)
    })
  })

  describe("word-count threshold", () => {
    test("returns false when fewer than 3 significant words (>4 chars) present", async () => {
      await writeFile(
        join(testDir, "AGENTS.md"),
        "# Rules\n\nhello world ok foo bar\n"
      )

      const result = await isAlreadyInAGENTS("use ok hi hello world", testDir)
      expect(result).toBe(false)
    })

    test("returns false when only 2 of 3 significant words match", async () => {
      await writeFile(
        join(testDir, "AGENTS.md"),
        "# Rules\n\nalways format files here\n"
      )

      const result = await isAlreadyInAGENTS("always format typescript", testDir)
      expect(result).toBe(false)
    })

    test("returns true when all 3 of 3 significant words match", async () => {
      await writeFile(
        join(testDir, "AGENTS.md"),
        "# Rules\n\nalways format typescript files here\n"
      )

      const result = await isAlreadyInAGENTS("always format typescript", testDir)
      expect(result).toBe(true)
    })
  })
})
