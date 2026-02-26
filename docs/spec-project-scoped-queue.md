# Spec: Project-Scoped Learning Queue

## Problem

The queue is global. `QueueEntry.projectPath` is already captured per-entry, but
nothing uses it. When `/reflect` runs in project A, it sees entries from projects
B and C, judges them "vague or irrelevant to current project", and clears the
entire queue — deleting learnings that were valid for B and C.

## Desired Behaviour

- `reflect_queue(read)` — returns **only** entries whose `projectPath` matches
  the current project directory.
- `reflect_queue(count)` — counts **only** entries for the current project.
- `reflect_queue(clear)` — deletes **only** entries for the current project;
  entries belonging to other projects are left untouched.
- Entries with an empty `projectPath` (e.g. produced by `reflect_scan`
  file-based discovery) are treated as **project-agnostic**: visible in every
  project's read/count view, but **never cleared by a project-scoped clear**.
  They require an explicit global clear (e.g. `/skip-reflect`) with user
  confirmation.

## Non-Goals

- No changes to how entries are written (capture hook already stores
  `projectPath` correctly).
- No changes to `reflect_scan` output (scan results are shown inline and never
  written back to the queue).
- No migration of existing queue data (empty `projectPath` fallback covers it).

---

## Changes Required

### 1. `src/storage/queue.ts`

#### `clearQueue(projectPath?: string): Promise<number>`

Add an optional `projectPath` parameter.

- **No argument** (existing callers) → clear entire queue (unchanged behaviour).
- **With `projectPath`** → remove only entries where
  `entry.projectPath === projectPath`.
  Entries with `entry.projectPath === ""` (project-agnostic) are **left
  untouched** — they accumulate until a global clear is issued.
  Return the count of removed entries.

> Project-agnostic entries are never silently discarded. The user must explicitly
> run `/skip-reflect` (no-arg `clearQueue()`) to discard them.
#### `queueSize(projectPath?: string): Promise<number>`

Add an optional `projectPath` parameter.

- **No argument** → return total count (unchanged).
- **With `projectPath`** → return count of entries where
  `entry.projectPath === projectPath || entry.projectPath === ""`.

#### `readQueue(projectPath?: string): Promise<QueueData>`

Add an optional `projectPath` parameter.

- **No argument** → return full queue (unchanged).
- **With `projectPath`** → return `QueueData` with `entries` filtered to those
  where `entry.projectPath === projectPath || entry.projectPath === ""`.

> **Why expose filtering at the storage layer?**  
> Keeps the tool layer thin. The mock-injection pattern in tests already
> intercepts at the ops level, so no test infrastructure changes are needed.

---

### 2. `src/tools/reflect-queue.ts`

#### `ReflectQueueOps` interface

Update injectable op signatures to accept the optional `projectPath`:

```ts
readQueue?: (projectPath?: string) => Promise<QueueData>
clearQueue?: (projectPath?: string) => Promise<number>
queueSize?: (projectPath?: string) => Promise<number>
```

#### `execute` handler

Pass `ctx.directory` as `projectPath` to all three ops:

```ts
case "read":   readQueue(ctx.directory)
case "count":  queueSize(ctx.directory)
case "clear":  clearQueue(ctx.directory)
```

`ctx.directory` is the project root OpenCode resolved when the plugin was
loaded — it is already threaded through `ReflectContext`.

---

### 3. `src/reflect.md`

No code change needed. The tool already receives `ctx.directory` and the
storage layer handles the filtering transparently.

---

## Filtering Rules (canonical)

**read / count / queueSize — what's visible:**
```
entry is visible for project P ⟺ entry.projectPath === P
                               || entry.projectPath === ""
```

**clear — what's removed:**
```
clearQueue(P)   → removes entries where entry.projectPath === P
                  (agnostic entries with "" are left untouched)
clearQueue()    → removes all entries
```

Empty string = project-agnostic (produced by file-based `reflect_scan`).

---

## Test Plan

### `src/storage/queue.test.ts` — new `describe` blocks

#### `readQueue` with `projectPath`
- Returns only entries matching the given path.
- Includes entries with empty `projectPath`.
- Excludes entries from a different project.
- Returns full queue when no `projectPath` is passed.

#### `clearQueue` with `projectPath`
- Removes only entries exactly matching the project path; returns correct count.
- Preserves entries from other projects.
- Preserves project-agnostic (empty path) entries — they are never removed
  by a project-scoped clear.
- Returns 0 when no entries match the project path.
- Returns full count and clears all when no `projectPath` is passed (unchanged).

#### `queueSize` with `projectPath`
- Returns count of matching entries + agnostic entries.
- Returns 0 when none match and no agnostic entries exist.
- Returns total when no `projectPath` is passed (unchanged).

### `test/unit/reflect-queue.test.ts` — extended tool tests

#### `action: read` with project filtering
- When queue has entries from multiple projects, tool returns only current
  project's entries (and agnostic ones).
- `mockReadQueue` is called with `ctx.directory` as argument.

#### `action: count` with project filtering
- `mockQueueSize` is called with `ctx.directory`.

#### `action: clear` with project filtering
- `mockClearQueue` is called with `ctx.directory`.
- Message reflects the count of cleared entries (not total queue size).
