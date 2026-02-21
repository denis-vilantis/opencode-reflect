---
description: "Clear the reflect queue without processing"
allowed-tools: [reflect_queue]
---

# /skip-reflect — Clear Queue Without Processing

The user wants to discard all pending learnings without processing them.

1. Use `reflect_queue` with action `count` to show how many entries will be discarded
2. Ask the user to confirm: "This will discard N pending learning(s). Are you sure?"
3. If confirmed, use `reflect_queue` with action `clear`
4. Report completion
