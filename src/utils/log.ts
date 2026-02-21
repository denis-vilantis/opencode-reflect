const DEBUG = process.env.OPENCODE_REFLECT_DEBUG === "1"

export const log = {
  info(message: string): void {
    console.log(`[opencode-reflect] ${message}`)
  },

  warn(message: string): void {
    console.warn(`[opencode-reflect] ${message}`)
  },

  error(message: string, error?: unknown): void {
    if (error) {
      console.error(`[opencode-reflect] ${message}`, error)
    } else {
      console.error(`[opencode-reflect] ${message}`)
    }
  },

  debug(message: string): void {
    if (DEBUG) {
      console.log(`[opencode-reflect:debug] ${message}`)
    }
  },
}
