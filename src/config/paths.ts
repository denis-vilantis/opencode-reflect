import { join } from "node:path"
import { homedir } from "node:os"

export const DEFAULT_PATHS = {
  QUEUE_FILE: join(homedir(), ".local", "share", "opencode", "reflect-queue.json"),
  COOLDOWNS_FILE: join(homedir(), ".local", "share", "opencode", "reflect-cooldowns.json"),
  SESSION_DIR: join(homedir(), ".local", "share", "opencode", "storage", "session"),
} as const
