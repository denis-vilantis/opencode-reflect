/**
 * Format scan results — converts structured scan entries into human-readable strings.
 *
 * Each entry is formatted as a numbered item with ISO timestamp, session ID,
 * matched pattern names with confidence scores, and the original message text.
 */
interface FormattableResult {
  timestamp: number
  sessionId: string
  text: string
  patterns: Array<{ pattern: string; confidence: number }>
}

export function formatScanResults(results: FormattableResult[]): string[] {
  return results.map((r, i) => {
    const date = new Date(r.timestamp).toISOString()
    const patterns = r.patterns.map((p) => `${p.pattern} (${p.confidence.toFixed(2)})`).join(", ")
    return `[${i + 1}] ${date} | session: ${r.sessionId}\n    Patterns: ${patterns}\n    Text: ${r.text}`
  })
}
