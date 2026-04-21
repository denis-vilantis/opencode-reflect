/**
 * Pattern detection for user corrections and learnings.
 * Ported from claude-reflect's reflect_utils.py detect_patterns().
 *
 * Pure regex — no LLM calls. Used by the capture hook for initial screening.
 * Semantic validation happens later during /reflect when the agent reasons inline.
 */

export interface PatternMatch {
  type: "explicit" | "guardrail" | "correction" | "positive" | "frustration"
  pattern: string
  confidence: number
  strength: "strong" | "weak"
  text: string
}

interface PatternDef {
  type: PatternMatch["type"]
  regex: RegExp
  confidence: number
  label: string
}

const CONFIDENCE = {
  EXPLICIT_REMEMBER: 0.90,
  EXPLICIT_ALWAYS_NEVER: 0.85,
  EXPLICIT_RULE: 0.90,
  EXPLICIT_FROM_NOW_ON: 0.90,
  EXPLICIT_IN_PROJECT: 0.85,
  GUARDRAIL_UNLESS: 0.90,
  GUARDRAIL_STOP: 0.85,
  GUARDRAIL_LEAVE_ALONE: 0.80,
  GUARDRAIL_SCOPE_LIMIT: 0.90,
  GUARDRAIL_MINIMAL: 0.85,
  CORRECTION_NO: 0.70,
  CORRECTION_DONT: 0.65,
  CORRECTION_THATS_WRONG: 0.85,
  CORRECTION_I_MEANT: 0.55,
  CORRECTION_I_TOLD_YOU: 0.85,
  CORRECTION_USE_X_NOT_Y: 0.80,
  CORRECTION_INSTEAD: 0.75,
  CORRECTION_WRONG_X: 0.80,
  CORRECTION_FIX: 0.75,
  CORRECTION_RTFM: 0.90,
  CORRECTION_STOP_BEING_DUMB: 0.85,
  CORRECTION_DIDNT_WORK: 0.70,
  POSITIVE: 0.70,
  FRUSTRATION_PROFANITY: 0.80,
  FRUSTRATION_INTENSE: 0.75,
  FRUSTRATION_REPEAT: 0.85,
} as const

const TEXT_LENGTH = {
  MIN_PATTERN: 5,
  SHORT_CORRECTION: 50,
  MAX_LONG: 500,
  MAX_WEAK_PATTERN: 150,
} as const

const CONFIDENCE_ADJUSTMENT = {
  SHORT_BOOST: 0.10,
  LONG_PENALTY: 0.10,
  MAX: 0.95,
} as const

const STRONG_THRESHOLD = 0.70
export const MAX_CAPTURE_PROMPT_LENGTH = 500

const PATTERNS: PatternDef[] = [
  { type: "explicit", regex: /\bremember\s*:/i, confidence: CONFIDENCE.EXPLICIT_REMEMBER, label: "remember:" },
  { type: "explicit", regex: /\balways\s+(?:use|do|prefer|make sure)/i, confidence: CONFIDENCE.EXPLICIT_ALWAYS_NEVER, label: "always do X" },
  { type: "explicit", regex: /\bnever\s+(?:use|do|add|create|make)/i, confidence: CONFIDENCE.EXPLICIT_ALWAYS_NEVER, label: "never do X" },
  { type: "explicit", regex: /\brule\s*:/i, confidence: CONFIDENCE.EXPLICIT_RULE, label: "rule:" },
  { type: "explicit", regex: /\bfrom now on\b/i, confidence: CONFIDENCE.EXPLICIT_FROM_NOW_ON, label: "from now on" },
  { type: "explicit", regex: /\bin this (?:project|repo|codebase)\b/i, confidence: CONFIDENCE.EXPLICIT_IN_PROJECT, label: "in this project" },
  { type: "guardrail", regex: /\bdon'?t\s+(?:add|create|modify|touch|change)\b.*\bunless\b/i, confidence: CONFIDENCE.GUARDRAIL_UNLESS, label: "don't X unless" },
  { type: "guardrail", regex: /\bstop\s+(?:refactoring|changing|modifying|adding|using)/i, confidence: CONFIDENCE.GUARDRAIL_STOP, label: "stop doing X" },
  { type: "guardrail", regex: /\bleave\s+(?:\S+\s+)*alone\b/i, confidence: CONFIDENCE.GUARDRAIL_LEAVE_ALONE, label: "leave alone" },
  { type: "guardrail", regex: /\bdon'?t\s+(?:commit|push|deploy|switch|rebuild)\s+(?:unless|until|without)/i, confidence: CONFIDENCE.GUARDRAIL_UNLESS, label: "don't deploy unless" },
  { type: "guardrail", regex: /\bonly\s+change\s+what\s+I\s+ask/i, confidence: CONFIDENCE.GUARDRAIL_SCOPE_LIMIT, label: "only change what asked" },
  { type: "guardrail", regex: /\bdon'?t\s+over[- ]?engineer/i, confidence: CONFIDENCE.GUARDRAIL_MINIMAL, label: "don't over-engineer" },
  { type: "guardrail", regex: /\b(?:only\s+)?(?:make\s+)?minimal\s+changes\b/i, confidence: CONFIDENCE.GUARDRAIL_MINIMAL, label: "minimal changes" },
  { type: "correction", regex: /^no[,.]?\s/i, confidence: CONFIDENCE.CORRECTION_NO, label: "no, ..." },
  { type: "correction", regex: /^don'?t\b/i, confidence: CONFIDENCE.CORRECTION_DONT, label: "don't ..." },
  { type: "correction", regex: /\bthat'?s\s+(?:wrong|incorrect|not right|not what)/i, confidence: CONFIDENCE.CORRECTION_THATS_WRONG, label: "that's wrong" },
  { type: "correction", regex: /\bi\s+(?:meant|said|want|need)\b/i, confidence: CONFIDENCE.CORRECTION_I_MEANT, label: "I meant ..." },
  { type: "correction", regex: /\bi\s+told\s+you\b/i, confidence: CONFIDENCE.CORRECTION_I_TOLD_YOU, label: "I told you" },
  { type: "correction", regex: /\buse\s+\S+\s+(?:not|instead of)\s+\S+/i, confidence: CONFIDENCE.CORRECTION_USE_X_NOT_Y, label: "use X not Y" },
  { type: "correction", regex: /\binstead\s*,?\s+(?:use|do|try)\b/i, confidence: CONFIDENCE.CORRECTION_INSTEAD, label: "instead, use X" },
  { type: "correction", regex: /\bwrong\s+(?:file|path|directory|approach|method)/i, confidence: CONFIDENCE.CORRECTION_WRONG_X, label: "wrong X" },
  { type: "correction", regex: /^(?:fix|clean it up|clean up)\b/i, confidence: CONFIDENCE.CORRECTION_FIX, label: "fix/clean up" },
  { type: "correction", regex: /\brtfm\b/i, confidence: CONFIDENCE.CORRECTION_RTFM, label: "rtfm" },
  { type: "correction", regex: /\b(?:stop|quit)\s+(?:being\s+)?(?:dumb|stupid|playing dumb)/i, confidence: CONFIDENCE.CORRECTION_STOP_BEING_DUMB, label: "stop being dumb" },
  { type: "correction", regex: /\bdid(?:n'?t| not)\s+(?:work|fix)/i, confidence: CONFIDENCE.CORRECTION_DIDNT_WORK, label: "didn't work" },
  { type: "positive", regex: /\b(?:perfect|exactly right|great approach|that'?s (?:correct|right|good))\b/i, confidence: CONFIDENCE.POSITIVE, label: "positive reinforcement" },
  { type: "frustration", regex: /\b(?:ffs|wtf|wtaf|wth|omfg|fuck(?:ing)?|bullshit|bs|damn\s+it|holy\s+(?:shit|crap|hell)|for\s+(?:fuck|christ)(?:'?s)?\s+sake)\b/i, confidence: CONFIDENCE.FRUSTRATION_PROFANITY, label: "profanity" },
  { type: "frustration", regex: /\b(?:are\s+you\s+(?:serious(?:ly)?|kidding(?:\s+me)?|blind|drunk|high|smoking|smokin|on\s+crack)|this\s+is\s+(?:ridiculous|insane|absurd)|unbelievable|i\s+give\s+up|jesus\s+(?:christ|fucking\s+christ))\b/i, confidence: CONFIDENCE.FRUSTRATION_INTENSE, label: "intense frustration" },
  { type: "frustration", regex: /\b(?:how\s+many\s+times|we(?:'ve|\s+have)\s+(?:been\s+over|discussed)\s+this|same\s+(?:mistake|error|issue)\s+again)\b/i, confidence: CONFIDENCE.FRUSTRATION_REPEAT, label: "repeated frustration" },
]

/**
 * Patterns that indicate a message is NOT a learning (false positive filter).
 */
const FALSE_POSITIVE_FILTERS: RegExp[] = [
  /\?\s*$/,                          // Questions
  /^(?:please|can you|could you)\b/i, // Task requests
  /^(?:show me|tell me|explain)\b/i,  // Information requests
  /^(?:run|execute|build|test)\b/i,   // Commands
  /^(?:yes|ok|sure|thanks|thank you)\b/i, // Acknowledgments
]

/**
 * Detect correction/learning patterns in a user message.
 * Returns all matches sorted by confidence (highest first).
 */
export function detectPatterns(text: string): PatternMatch[] {
  const trimmed = text.trim()

  const isKnownShortPattern = /^(?:fix|rtfm|ffs|wtf|wtaf|wth|bs|omfg)$/i.test(trimmed)
  
  if (trimmed.length < TEXT_LENGTH.MIN_PATTERN && !isKnownShortPattern) return []

  const hasRememberPrefix = /^\s*remember\s*:/i.test(trimmed)

  if (trimmed.length > MAX_CAPTURE_PROMPT_LENGTH && !hasRememberPrefix) return []

  // Check frustration patterns BEFORE false-positive filtering.
  // Frustrated messages (e.g. "are you smokin crack?") would otherwise be
  // dropped by the question-mark filter despite being valid feedback signals.
  const frustrationMatches: PatternMatch[] = []
  for (const pattern of PATTERNS) {
    if (pattern.type !== "frustration") continue
    if (pattern.regex.test(trimmed)) {
      frustrationMatches.push({
        type: "frustration",
        pattern: pattern.label,
        confidence: pattern.confidence,
        strength: pattern.confidence >= STRONG_THRESHOLD ? "strong" : "weak",
        text: trimmed,
      })
    }
  }
  if (frustrationMatches.length > 0) {
    return frustrationMatches.sort((a, b) => b.confidence - a.confidence)
  }

  for (const filter of FALSE_POSITIVE_FILTERS) {
    if (filter.test(trimmed)) return []
  }

  const isLong = trimmed.length > TEXT_LENGTH.MAX_LONG
  const matches: PatternMatch[] = []

  for (const pattern of PATTERNS) {
    if (pattern.type === "frustration") continue
    if (pattern.regex.test(trimmed)) {
      let adjustedConfidence = pattern.confidence

      if (trimmed.length < TEXT_LENGTH.SHORT_CORRECTION && pattern.type === "correction") {
        adjustedConfidence = Math.min(adjustedConfidence + CONFIDENCE_ADJUSTMENT.SHORT_BOOST, CONFIDENCE_ADJUSTMENT.MAX)
      }

      if (isLong) {
        adjustedConfidence = Math.max(adjustedConfidence - CONFIDENCE_ADJUSTMENT.LONG_PENALTY, 0)
      }

      const strength = adjustedConfidence >= STRONG_THRESHOLD ? "strong" : "weak"
      
      if (strength === "weak" && trimmed.length > TEXT_LENGTH.MAX_WEAK_PATTERN) {
        continue
      }

      matches.push({
        type: pattern.type,
        pattern: pattern.label,
        confidence: adjustedConfidence,
        strength,
        text: trimmed,
      })
    }
  }

  return matches.sort((a, b) => b.confidence - a.confidence)
}

const SYSTEM_CONTENT_PATTERNS = [
  /^$/,
  /^<[a-zA-Z_-]+[>\s]/,
  /^\{/,
  /\btool_result\b/i,
  /^this session is being continued/i,
  /^\[/,
  /^analysis\s*:/i,
  /^\*\*\w+[*:]/i,
] as const

export function shouldIncludeMessage(text: string): boolean {
  const trimmed = text.trim()
  return !SYSTEM_CONTENT_PATTERNS.some(pattern => pattern.test(trimmed))
}


