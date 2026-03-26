import { readFile, writeFile, mkdir } from "node:fs/promises"
import { join } from "node:path"
import { getErrorMessage } from "../utils/error"
import { log } from "../utils/log"
import { DEFAULT_PATHS } from "../config/paths"

const locks = new Map<string, Promise<void>>()

export interface CooldownEntry {
  key: string
  timestamp: number
  cooldownMs: number
}

export interface CooldownData {
  version: 1
  cooldowns: CooldownEntry[]
}

let _cooldownsFileOverride: string | undefined

export function setCooldownsFile(path: string | undefined): void {
  _cooldownsFileOverride = path
}

function resolveCooldownsPath(): string {
  return _cooldownsFileOverride ?? process.env.OPENCODE_REFLECT_COOLDOWNS_PATH ?? DEFAULT_PATHS.COOLDOWNS_FILE
}

function getCooldownsDir(): string {
  return join(resolveCooldownsPath(), "..")
}

export function getCooldownsFile(): string {
  return resolveCooldownsPath()
}

function emptyCooldowns(): CooldownData {
  return { version: 1, cooldowns: [] }
}

async function readCooldownsData(): Promise<CooldownData> {
  try {
    const raw = await readFile(getCooldownsFile(), "utf-8")
    const parsed: unknown = JSON.parse(raw)
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      Array.isArray(parsed) ||
      !Array.isArray((parsed as Record<string, unknown>).cooldowns)
    ) {
      log.warn("Cooldowns file has unexpected structure, resetting")
      return emptyCooldowns()
    }
    return parsed as CooldownData
  } catch (err) {
    const code = err instanceof Error && 'code' in err ? (err as NodeJS.ErrnoException).code : undefined
    if (code !== "ENOENT") {
      log.warn(`Failed to read cooldowns: ${getErrorMessage(err)}`)
    }
    return emptyCooldowns()
  }
}

async function writeCooldownsData(data: CooldownData): Promise<void> {
  const dir = getCooldownsDir()
  await mkdir(dir, { recursive: true })
  await writeFile(getCooldownsFile(), JSON.stringify(data, null, 2), "utf-8")
}

async function withLock<T>(file: string, fn: () => Promise<T>): Promise<T> {
  const existing = locks.get(file)

  const operation = (async () => {
    if (existing) await existing
    return await fn()
  })()

  const voidOp = operation.then(() => {}, () => {})
  locks.set(file, voidOp)

  try {
    return await operation
  } finally {
    if (locks.get(file) === voidOp) {
      locks.delete(file)
    }
  }
}

export async function isOnCooldown(key: string): Promise<boolean> {
  const data = await readCooldownsData()
  const now = Date.now()
  
  const entry = data.cooldowns.find((e) => e.key === key)
  if (!entry) return false
  
  const expiresAt = entry.timestamp + entry.cooldownMs
  if (now < expiresAt) return true
  
  return false
}

export async function setCooldown(key: string, cooldownMs: number): Promise<void> {
  return withLock(getCooldownsFile(), async () => {
    const data = await readCooldownsData()
    
    const existingIndex = data.cooldowns.findIndex((e) => e.key === key)
    const entry: CooldownEntry = {
      key,
      timestamp: Date.now(),
      cooldownMs,
    }
    
    if (existingIndex >= 0) {
      data.cooldowns[existingIndex] = entry
    } else {
      data.cooldowns.push(entry)
    }
    
    await writeCooldownsData(data)
  })
}

export async function clearCooldown(key: string): Promise<void> {
  return withLock(getCooldownsFile(), async () => {
    const data = await readCooldownsData()
    data.cooldowns = data.cooldowns.filter((e) => e.key !== key)
    await writeCooldownsData(data)
  })
}

export async function clearAllCooldowns(): Promise<void> {
  return withLock(getCooldownsFile(), async () => {
    await writeCooldownsData(emptyCooldowns())
  })
}
