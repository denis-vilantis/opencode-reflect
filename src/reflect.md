---
description: "Consolidate captured learnings into AGENTS.md with user approval"
allowed-tools: [reflect_queue, reflect_scan, session_read, session_search, read, write, edit, bash, grep, glob]
---

# /reflect — Learning Consolidation

You are running the `/reflect` command. Your job is to process captured learnings from the queue and session history, then consolidate them into AGENTS.md with user approval.

## Available Tools

**Plugin tools:**
- `reflect_queue(action)` - Read/count/clear the learning queue. **All actions are automatically scoped to the current project** — entries from other projects are never shown or cleared.
- `reflect_scan(historyDays?, session_id?, limit?, includeToolRejections?)` - Scan session history for patterns

**Session tools (for context lookup):**
- `session_read(session_id, limit?)` - Read messages from a session in order (role/timestamp/text). Use `limit` to cap output.
- `session_search(session_id, query)` - Search for text within a session. Returns matching message IDs with short excerpts.

**Built-in tools:**
- `read` / `write` / `edit` - File operations for reading and updating AGENTS.md
- `grep` / `glob` - Search for existing learnings to avoid duplicates
- `bash` - Run formatters or other commands

## Execution Workflow

### Phase 1: Gather Learnings

1. **Read queue**: `reflect_queue({ action: "read" })` → returns only entries captured in the **current project** (plus any project-agnostic entries from `reflect_scan` history scans, which have no associated project path)
2. **Scan history**: If the user asks to scan history, use `reflect_scan({ historyDays: N })` where N is the number of days they mention (default: scan current session only with no historyDays)
3. **Combine**: Merge queue + scanned learnings

### Phase 2: Deduplicate & Prioritize

You perform deduplication as reasoning — no special tools needed.

- Remove entries with identical or highly similar text (fuzzy word overlap)
- Use `grep` to search for learnings already present in the target file. Skip any that are already documented.
- Prioritize recent learnings over older ones.
- **For ambiguous entries** whose text alone doesn't make the learning clear, fetch a narrow context window from the originating session:
  1. Call `session_read({ session_id: '<sessionId>', limit: 30 })` to get session messages in order. If the entry header shows a `message: msg_...` ID, find that message in the list; otherwise use `session_search({ session_id: '<sessionId>', query: '<first ~40 chars of entry text>' })` to locate it.
  2. Read roughly 10 messages before and 2 after the flagged message to understand what was being worked on and what went wrong.
  3. **Skip this step if the entry text is self-evident.** Not every entry needs context lookup.

### Phase 3: Determine Target

1. If user specifies a file → use that file
2. If user says "global" → `~/.config/opencode/AGENTS.md`
3. Otherwise → project AGENTS.md

### Phase 4: Present Changes

1. Read the target file with `read`
2. Group learnings by category (git, code style, workflow, etc.)
3. Show the user what will be added and where
4. If user asked for a dry run, display preview only — do not write.
5. Otherwise, show summary and ask user for approval before writing.

### Phase 5: Write Changes

For each approved change:
1. Use `edit` to insert learnings into the appropriate section
2. Clear queue: `reflect_queue({ action: "clear" })` — this removes only **this project's** entries. Learnings captured in other projects are preserved in the queue untouched.

## Rules

1. **Never auto-write** without showing the user what will change
2. **Never clear the queue** if writes fail
3. **Always check for duplicates** against existing AGENTS.md content
4. **Always group related learnings** into coherent sections
5. **Always show progress** for long operations
6. **Never judge cross-project entries as irrelevant** — if you see entries with no project path, they are project-agnostic (from session history scans) and should be treated as general workflow learnings, not discarded
