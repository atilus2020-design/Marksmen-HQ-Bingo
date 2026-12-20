# Agent team handbook

Context for the expert agents in `.claude/agents/` (used by Claude Code and by the in-app Agent Console).

## The mission in one paragraph
Marksmen HQ helps a church men's ministry keep its 2027 goals with **brotherhood and accountability**. It must feel like a **game** (bingo boards, celebrations, group points) but never embarrass a man or rank anyone's spiritual worth: **groups compete; individuals are only recognized.** Users are volunteers on phones. Simple beats clever.

## Current agents
| Agent | Model | Use for |
|---|---|---|
| `bingo-engineer` | opus | features and fixes across Next.js, Supabase schema/RLS, calc module |
| `ui-accessibility` | sonnet | layout, mobile polish, dark mode, WCAG fixes, game feel |
| `qa-tester` | sonnet | unit, DB-permission, e2e and accessibility tests |
| `docs-writer` | haiku | guides, README, resource-center copy |
| `security-reviewer` | opus | read-only review of RLS, auth, uploads, Agent Console |

## Creating an agent
`.claude/agents/<slug>.md`, slug = lowercase letters, digits, dashes:
```markdown
---
name: <slug>
description: One sentence: when to use this agent.
model: opus | sonnet | haiku | inherit
personality: One or two sentences shown in the Agent Console.
tools: Read, Grep, Glob, Edit, Write   # Claude Code only; the console always gives list/read/propose
---
System prompt: role, which docs to read first, rules, what "done" means.
```
The console picks it up on the next deploy (`scripts/build-agents.mjs`). Keep prompts short and specific: point to these docs instead of copying them.

## Ground rules for every agent
1. **Read before you write:** `docs/README.md` → the topic file → the code you'll change.
2. **Derived values** live in `src/lib/bingo/calc.ts` with tests. Never add stored columns for status, pace, lines, health, points or participation.
3. **Schema:** new file in `supabase/migrations/` (14-digit timestamp + snake_case). RLS on every new table, plus a cross-group "cannot" test in `tests/db/permissions.test.ts`.
4. **Server actions:** Zod-parse input, re-check the role from the database, write through RLS, `done()`/`fail()` from `src/lib/actions-util.ts`.
5. **UI:** phone first (360–390 px), 44 px targets, labels on inputs, text + icon with every color, dark mode, reduced motion. Add new pages to the axe test list.
6. **Privacy:** sensitive goals = counts and anonymous feedback only. Tech admin never sees finances, evidence or individual participation. No personal data in logs, tests or chats.
7. **Tests:** run `npm run typecheck && npm run lint && npm run test:unit`; DB/e2e when the change touches them. Never weaken a test to pass.
8. **In the Agent Console** you can only list/read files and propose full-file changes on allow-listed paths; a human approves. Say how to test your change in the summary.
9. **Words:** use the app's vocabulary: square, bingo, blackout, free space, on track / needs attention / behind, submit for review, return with note, GovernMen, group leader.

## Where things are
See [architecture.md](architecture.md). Quick map: pages `src/app/(app)/*`, actions `src/app/actions/*`, calc `src/lib/bingo/*`, data loading `src/lib/data.ts`, components `src/components/*`, SQL `supabase/migrations/*`, tests `tests/*`.

## Backlog ideas (later phases from the brief)
Streaks; quarterly and brotherhood challenges; mystery bonus squares; cross-group competitions; annual awards; web push notifications; CSP header; CI workflow; avatar uploads; per-user passkeys for the Agent Console.
