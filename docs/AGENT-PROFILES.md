# Agent profiles

How models are split across work in this project.

| Role | Model | Used for |
|---|---|---|
| Advisor | Claude Opus (`opus`) | Plans, design decisions, reviewing a finished change, resolving trade-offs. Does not do bulk reading or bulk editing. |
| Worker (subagents) | Claude Sonnet (`sonnet`) | Implementing an approved plan: edits across files, tests, screen-by-screen changes. |
| Reader | Claude Haiku (`haiku`) | Fetching and reading: grep sweeps, counting values, reading docs, collecting file lists, audits that only gather data. |

## Rules

1. Haiku reads first and returns a compact report. Nobody else re-reads the same files.
2. Opus is consulted before a plan is shown to the user and after a large change lands. It sees the reports, not raw files.
3. Sonnet subagents get one bounded job each (one screen, one component group) and must not touch files outside it.
4. Set the model per spawn with the Agent tool's `model` parameter (`haiku`, `sonnet`, `opus`). The main session model is chosen with `/model`.
5. Nothing here overrides the repo rules in `CLAUDE.md` (small commits, never push, no attribution, never touch `.next`).
