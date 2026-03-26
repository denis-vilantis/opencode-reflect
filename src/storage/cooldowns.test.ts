import { describe, it, expect, beforeEach, afterEach } from "bun:test"
import { isOnCooldown, setCooldown, clearCooldown, clearAllCooldowns, setCooldownsFile } from "./cooldowns"
import { mkdtemp, rm } from "node:fs/promises"
import { join } from "node:path"
import { tmpdir } from "node:os"

describe("cooldown operations", () => {
  let tempDir: string

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "reflect-cooldown-test-"))
    setCooldownsFile(join(tempDir, "cooldowns.json"))
  })

  afterEach(async () => {
    setCooldownsFile(undefined)
    await rm(tempDir, { recursive: true, force: true })
  })

  it("isOnCooldown returns false when file doesn't exist", async () => {
    const result = await isOnCooldown("test-key")
    expect(result).toBe(false)
  })

  it("setCooldown creates entry and isOnCooldown returns true", async () => {
    await setCooldown("test-key", 60000) // 1 minute
    const result = await isOnCooldown("test-key")
    expect(result).toBe(true)
  })

  it("isOnCooldown returns false after cooldown expires", async () => {
    await setCooldown("test-key", 1) // 1ms
    await new Promise((resolve) => setTimeout(resolve, 10)) // wait 10ms
    const result = await isOnCooldown("test-key")
    expect(result).toBe(false)
  })

  it("clearCooldown removes entry", async () => {
    await setCooldown("test-key", 60000)
    await clearCooldown("test-key")
    const result = await isOnCooldown("test-key")
    expect(result).toBe(false)
  })

  it("clearAllCooldowns removes all entries", async () => {
    await setCooldown("key1", 60000)
    await setCooldown("key2", 60000)
    await setCooldown("key3", 60000)

    await clearAllCooldowns()

    expect(await isOnCooldown("key1")).toBe(false)
    expect(await isOnCooldown("key2")).toBe(false)
    expect(await isOnCooldown("key3")).toBe(false)
  })

  it("different keys are independent", async () => {
    await setCooldown("key1", 60000)

    const key2OnCooldown = await isOnCooldown("key2")
    const key1OnCooldown = await isOnCooldown("key1")

    expect(key2OnCooldown).toBe(false)
    expect(key1OnCooldown).toBe(true)
  })

  it("updating cooldown extends it", async () => {
    await setCooldown("test-key", 1) // 1ms
    await setCooldown("test-key", 60000) // immediately update to 1 minute
    await new Promise((resolve) => setTimeout(resolve, 10)) // wait 10ms

    const result = await isOnCooldown("test-key")
    expect(result).toBe(true)
  })
})
