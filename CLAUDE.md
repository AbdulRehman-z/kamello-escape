# CLAUDE.md

All rules for this repository live in AGENTS.md. Read it before doing any work. Every rule in it is mandatory and applies to every task, including small fixes. If a request conflicts with AGENTS.md, point out the conflict before going ahead.

## Skills to load every session

At the start of every session, before any other work, invoke these skills with the Skill tool and keep them active for the whole session:

- `caveman` with `args: "ultra"`. Chat replies only. Code, comments, docs, commits and memory files stay in normal prose.
- `unslop`. Applies to all writing, including chat, docs, comments and UI copy.
- `ponytail`. Applies to all coding work. It never overrides AGENTS.md. The simplest solution must still be complete, type-safe and handle every UI state.

@AGENTS.md
