import { describe, it, expect } from "bun:test"
import { detectPatterns, shouldIncludeMessage } from "./patterns"

describe("detectPatterns", () => {
  describe("explicit patterns", () => {
    it("detects 'remember:' prefix", () => {
      const matches = detectPatterns("remember: always use snake_case for variables")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].type).toBe("explicit")
      expect(matches[0].pattern).toBe("remember:")
      expect(matches[0].confidence).toBe(0.90)
    })

    it("detects 'always use' pattern", () => {
      const matches = detectPatterns("always use relative imports in this project")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].type).toBe("explicit")
      expect(matches[0].pattern).toBe("always do X")
    })

    it("detects 'never use' pattern", () => {
      const matches = detectPatterns("never use any type assertions in this codebase")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].type).toBe("explicit")
      expect(matches[0].pattern).toBe("never do X")
    })

    it("detects 'rule:' prefix", () => {
      const matches = detectPatterns("rule: all modules must export a default function")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].pattern).toBe("rule:")
    })

    it("detects 'from now on' pattern", () => {
      const matches = detectPatterns("from now on, run tests before committing")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].pattern).toBe("from now on")
    })

    it("detects 'in this project' pattern", () => {
      const matches = detectPatterns("in this project we use alejandra for formatting")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].pattern).toBe("in this project")
    })
  })

  describe("guardrail patterns", () => {
    it("detects 'don't X unless' pattern", () => {
      const matches = detectPatterns("don't add dependencies unless I explicitly approve them")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.type === "guardrail")).toBe(true)
    })

    it("detects 'stop refactoring' pattern", () => {
      const matches = detectPatterns("stop refactoring the auth module")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "stop doing X")).toBe(true)
    })

    it("detects 'leave alone' pattern", () => {
      const matches = detectPatterns("leave that file alone, it works fine")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "leave alone")).toBe(true)
    })

    it("detects 'don't commit unless' pattern", () => {
      const matches = detectPatterns("don't commit unless I tell you to")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "don't deploy unless")).toBe(true)
    })
  })

  describe("correction patterns", () => {
    it("detects 'no, ...' correction", () => {
      const matches = detectPatterns("no, use the other function instead")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.type === "correction")).toBe(true)
    })

    it("detects 'that's wrong' correction", () => {
      const matches = detectPatterns("that's wrong, the config file is in /etc not /var")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "that's wrong")).toBe(true)
    })

    it("detects 'use X not Y' correction", () => {
      const matches = detectPatterns("use mkIf not if-then-else for module conditions")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "use X not Y")).toBe(true)
    })

    it("detects 'instead, use' correction", () => {
      const matches = detectPatterns("instead, use inherit (lib) for explicit imports")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "instead, use X")).toBe(true)
    })

    it("detects 'wrong file' correction", () => {
      const matches = detectPatterns("wrong file, the config is in modules/home/")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "wrong X")).toBe(true)
    })

    it("boosts confidence for short correction messages", () => {
      const matches = detectPatterns("no, use pkgs.lib instead")
      const correction = matches.find((m) => m.type === "correction")
      expect(correction).toBeDefined()
      // Short message (< 50 chars) + correction type = boosted confidence
      expect(correction!.confidence).toBeGreaterThan(0.70)
    })

    it("detects 'fix' command", () => {
      const matches = detectPatterns("fix")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "fix/clean up")).toBe(true)
    })

    it("detects 'clean it up' command", () => {
      const matches = detectPatterns("clean it up")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "fix/clean up")).toBe(true)
    })

    it("detects 'rtfm' correction", () => {
      const matches = detectPatterns("rtfm")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "rtfm")).toBe(true)
      const rtfm = matches.find((m) => m.pattern === "rtfm")
      expect(rtfm!.confidence).toBeGreaterThanOrEqual(0.90)
    })

    it("detects 'stop being dumb' correction", () => {
      const matches = detectPatterns("stop being dumb")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "stop being dumb")).toBe(true)
    })

    it("detects 'didn't work' correction", () => {
      const matches = detectPatterns("that didn't work")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "didn't work")).toBe(true)
    })
  })

  describe("positive patterns", () => {
    it("detects positive reinforcement", () => {
      const matches = detectPatterns("perfect, that's exactly the pattern we want")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.type === "positive")).toBe(true)
    })

    it("detects 'exactly right' pattern", () => {
      const matches = detectPatterns("exactly right, keep using that approach")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.type === "positive")).toBe(true)
    })
  })

  describe("false positive filtering", () => {
    it("rejects questions", () => {
      const matches = detectPatterns("don't you think we should use a different approach?")
      expect(matches.length).toBe(0)
    })

    it("rejects task requests with 'please'", () => {
      const matches = detectPatterns("please add a new function for authentication")
      expect(matches.length).toBe(0)
    })

    it("rejects task requests with 'can you'", () => {
      const matches = detectPatterns("can you refactor this module to use hooks?")
      expect(matches.length).toBe(0)
    })

    it("rejects commands", () => {
      const matches = detectPatterns("run the test suite and show me failures")
      expect(matches.length).toBe(0)
    })

    it("rejects acknowledgments", () => {
      const matches = detectPatterns("yes that looks good thanks")
      expect(matches.length).toBe(0)
    })

    it("rejects very short messages", () => {
      const matches = detectPatterns("no")
      expect(matches.length).toBe(0)
    })

    it("rejects very long messages (> 2000 chars)", () => {
      const longText = "always use " + "a".repeat(2000)
      const matches = detectPatterns(longText)
      expect(matches.length).toBe(0)
    })
  })

  describe("sorting", () => {
    it("returns matches sorted by confidence (highest first)", () => {
      // This message matches multiple patterns
      const matches = detectPatterns("no, that's wrong — always use mkIf in this project")
      expect(matches.length).toBeGreaterThan(1)
      for (let i = 1; i < matches.length; i++) {
        expect(matches[i - 1].confidence).toBeGreaterThanOrEqual(matches[i].confidence)
      }
    })
  })

  describe("new patterns", () => {
    it("detects 'I told you' with high confidence", () => {
      const matches = detectPatterns("I told you to use snake_case")
      expect(matches.length).toBeGreaterThan(0)
      const match = matches.find((m) => m.pattern === "I told you")
      expect(match).toBeDefined()
      expect(match!.confidence).toBeGreaterThanOrEqual(0.85)
    })

    it("detects 'only change what I asked'", () => {
      const matches = detectPatterns("only change what I asked for, nothing else")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "only change what asked")).toBe(true)
    })

    it("detects 'don't over-engineer'", () => {
      const matches = detectPatterns("don't over-engineer the solution")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "don't over-engineer")).toBe(true)
    })

    it("detects 'minimal changes'", () => {
      const matches = detectPatterns("only make minimal changes to fix the bug")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "minimal changes")).toBe(true)
    })

    it("detects 'stop using'", () => {
      const matches = detectPatterns("stop using console.log for debugging")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches.some((m) => m.pattern === "stop doing X")).toBe(true)
    })
  })

  describe("frustration patterns", () => {
    it("detects 'ffs' as frustration", () => {
      const matches = detectPatterns("ffs")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].type).toBe("frustration")
      expect(matches[0].pattern).toBe("profanity")
    })

    it("detects 'wtf' as frustration", () => {
      const matches = detectPatterns("wtf")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].type).toBe("frustration")
    })

    it("detects 'bs' as frustration", () => {
      const matches = detectPatterns("bs")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].type).toBe("frustration")
    })

    it("detects 'bullshit' in context as frustration", () => {
      const matches = detectPatterns("bullshit, that's not what I said")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].type).toBe("frustration")
    })

    it("detects frustrated question despite trailing question mark", () => {
      const matches = detectPatterns("are you smokin crack?")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].type).toBe("frustration")
    })

    it("detects 'are you serious' as intense frustration", () => {
      const matches = detectPatterns("are you serious right now")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].type).toBe("frustration")
      expect(matches[0].pattern).toBe("intense frustration")
    })

    it("detects 'how many times' as high-confidence repeated frustration", () => {
      const matches = detectPatterns("how many times do I have to say this?")
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].type).toBe("frustration")
      expect(matches[0].pattern).toBe("repeated frustration")
      expect(matches[0].confidence).toBeGreaterThanOrEqual(0.85)
    })

    it("frustration matches are sorted by confidence (highest first)", () => {
      const matches = detectPatterns("what the fuck, how many times")
      expect(matches.length).toBeGreaterThan(0)
      for (let i = 1; i < matches.length; i++) {
        expect(matches[i - 1].confidence).toBeGreaterThanOrEqual(matches[i].confidence)
      }
    })

    it("frustration match has correct strength for confidence >= 0.70", () => {
      const matches = detectPatterns("ffs")
      expect(matches[0].strength).toBe("strong")
    })
  })

  describe("multiple patterns boost", () => {    it("returns multiple matches when message triggers several patterns", () => {
      const matches = detectPatterns("no, that's wrong — always use mkIf in this project")
      expect(matches.length).toBeGreaterThan(2)
    })
  })

  describe("long message handling", () => {
    it("rejects messages > 500 chars without remember: prefix", () => {
      const longMsg = "always use snake_case for variables. " + "x".repeat(500)
      const matches = detectPatterns(longMsg)
      expect(matches.length).toBe(0)
    })

    it("allows long messages with 'remember:' prefix past 500-char max", () => {
      const longRemember = "remember: " + "a".repeat(600)
      const matches = detectPatterns(longRemember)
      expect(matches.length).toBeGreaterThan(0)
      expect(matches[0].pattern).toBe("remember:")
    })
  })

  describe("false negative prevention", () => {
    it("rejects error descriptions (not corrections)", () => {
      const matches = detectPatterns("the error is: could not connect to database")
      expect(matches.length).toBe(0)
    })

    it("rejects bug reports (not corrections)", () => {
      const matches = detectPatterns("it just opens and closes, is not working")
      expect(matches.length).toBe(0)
    })
  })
})

describe("shouldIncludeMessage", () => {
  it("includes normal user messages", () => {
    expect(shouldIncludeMessage("remember: always use nix fmt")).toBe(true)
  })

  it("includes correction messages", () => {
    expect(shouldIncludeMessage("no, use mkIf not if-then-else")).toBe(true)
  })

  it("includes remember marker messages", () => {
    expect(shouldIncludeMessage("remember: run tests before committing")).toBe(true)
  })

  it("excludes empty strings", () => {
    expect(shouldIncludeMessage("")).toBe(false)
  })

  it("excludes whitespace-only strings", () => {
    expect(shouldIncludeMessage("   \n\t  ")).toBe(false)
  })

  it("excludes XML tags (system-reminder)", () => {
    expect(shouldIncludeMessage("<system-reminder>use context7 mcp every time</system-reminder>")).toBe(false)
  })

  it("excludes XML tags (task-notification)", () => {
    expect(shouldIncludeMessage("<task-notification>TODO CONTINUATION</task-notification>")).toBe(false)
  })

  it("excludes JSON strings", () => {
    expect(shouldIncludeMessage('{"role": "system", "content": "always use X"}')).toBe(false)
  })

  it("excludes tool_result content", () => {
    expect(shouldIncludeMessage("tool_result: use mkIf instead of if-then-else")).toBe(false)
  })

  it("excludes session continuation markers", () => {
    expect(shouldIncludeMessage("This session is being continued from a previous conversation")).toBe(false)
  })

  it("excludes system reminder with correction pattern", () => {
    expect(shouldIncludeMessage("<system-reminder>use context7 not manual search</system-reminder>")).toBe(false)
  })

  it("excludes task notification with correction pattern", () => {
    expect(shouldIncludeMessage("<task-notification>always run tests first</task-notification>")).toBe(false)
  })

  it("excludes bracket-prefixed content", () => {
    expect(shouldIncludeMessage("[tool_use_id: abc123] remember: use nix fmt")).toBe(false)
  })

  it("excludes analysis-prefixed content", () => {
    expect(shouldIncludeMessage("Analysis: the user wants to always use mkIf")).toBe(false)
  })

  it("excludes bold markdown prefixed content", () => {
    expect(shouldIncludeMessage("**Note:** always use snake_case in this project")).toBe(false)
  })
})

describe("weak pattern skipping", () => {
  it("skips weak patterns on long messages (>150 chars)", () => {
    const longText = "I meant to say " + "x".repeat(140)
    const matches = detectPatterns(longText)
    expect(matches.length).toBe(0)
  })

  it("allows weak patterns on short messages (≤150 chars)", () => {
    const shortText = "I meant to use typescript here"
    const matches = detectPatterns(shortText)
    expect(matches.length).toBeGreaterThan(0)
    expect(matches[0].strength).toBe("weak")
    expect(matches[0].confidence).toBeLessThan(0.70)
  })

  it("allows strong patterns on long messages", () => {
    const longText = "no, that's wrong. " + "x".repeat(200)
    const matches = detectPatterns(longText)
    expect(matches.length).toBeGreaterThan(0)
    expect(matches[0].strength).toBe("strong")
    expect(matches[0].confidence).toBeGreaterThanOrEqual(0.70)
  })
})
