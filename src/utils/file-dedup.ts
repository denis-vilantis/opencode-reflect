/**
 * File deduplication — checks whether a learning is already present in AGENTS.md.
 *
 * Uses two-pass matching: exact substring first, then fuzzy word matching
 * (≥3 of the first 5 significant words, length >4, with word-boundary anchoring).
 * Returns false if AGENTS.md cannot be read.
 */
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { log } from "./log"
import { getErrorMessage } from "./error"

function normalizeText(text: string): string {
  return text.toLowerCase().trim()
}

export async function isAlreadyInAGENTS(
  text: string,
  directory: string,
  agentsFile = "AGENTS.md"
): Promise<boolean> {
  const agentsPath = join(directory, agentsFile)
  
  try {
    const content = await readFile(agentsPath, "utf-8")
    const normalized = normalizeText(text)
    const contentLower = normalizeText(content)
    
    if (contentLower.includes(normalized)) {
      return true
    }
    
    const words = normalized.split(/\s+/).filter(word => word.length > 4)
    if (words.length < 3) return false
    
    const significantWords = words.slice(0, 5)
    const matchCount = significantWords.filter(word => {
      const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      const pattern = new RegExp(`\\b${escaped}\\b`, "i")
      return pattern.test(contentLower)
    }).length
    
    return matchCount >= Math.min(3, significantWords.length)
  } catch (err) {
    log.warn(`Failed to read AGENTS.md: ${getErrorMessage(err)}`)
    return false
  }
}
