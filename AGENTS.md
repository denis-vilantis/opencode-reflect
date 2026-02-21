# AGENTS.md

## Build Commands

```bash
bun install
bun run build
bun run typecheck
```

## Test Commands

**ALWAYS run tests in Docker. NEVER run `bun test` directly on the host.**

```bash
just test              # all tests (builds Docker image first)
just test-unit         # unit tests only
just test-integration  # integration tests only
```

The Docker image is built via `nix build .#docker-integration-tests` and loaded with `docker load`. Tests run inside `opencode-reflect-integration:latest` with `OPENCODE_REFLECT_QUEUE_PATH=/tmp/test-queue.json` to prevent polluting the host queue.

## Code Style

- TypeScript, ESM, Bun runtime
- No `any` types
- Plugin API: `@opencode-ai/plugin` (not MCP)

## Learnings

- Use "AGENTS" terminology instead of "CLAUDE" in documentation and code
- `bun run typecheck` only covers `src/` (test files are excluded from tsconfig `include`). Type errors in test files show up in LSP but not in the typecheck command.
- The capture hook false-positives on explore-agent prompts (long CONTEXT/GOAL/MUST DO blocks match patterns). These should be cleared without processing.
- When reviewing JavaScript mutex/lock code, account for the single-threaded event loop: code between two synchronous statements cannot be interleaved by concurrent callers, even in async functions.