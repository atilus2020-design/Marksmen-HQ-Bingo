# Marksmen HQ: documentation index

*Where brotherhood meets accountability.* Marksmen HQ is the installable web app (PWA) of the Marksmen Ministry at The Ark Church of God. It replaces WhatsApp threads and spreadsheets with one database: 2027 goals as interactive 5×5 bingo boards, plus evidence, approvals, weekly reports, events, finances and a leadership dashboard.

This folder is the shared context for the people **and the AI agents** who build and run the app. Each topic has one file. Read [agent-team.md](agent-team.md) first if you are an agent.

| Topic | File | Read it when… |
|---|---|---|
| Architecture | [architecture.md](architecture.md) | you need the big picture: stack, folders, request flow |
| Bingo rules & calculations | [bingo-rules.md](bingo-rules.md) | you touch status colors, pace, bingo lines, health, points |
| Data model & row-level security | [data-model-and-rls.md](data-model-and-rls.md) | you change tables, policies, RPCs or triggers |
| App security & privacy | [security.md](security.md) | you change auth, uploads, roles, exports or personal data |
| Agent Console: overview & setup | [agent-console.md](agent-console.md) | you set up or use the in-app Agent Console |
| Agent Console: security research | [agent-console-security.md](agent-console-security.md) | you change anything that lets an agent touch the repo |
| Agent Console: long jobs on Netlify | [agent-console-long-jobs.md](agent-console-long-jobs.md) | an agent job is slow, times out or retries |
| Testing | [testing.md](testing.md) | you write or run tests (unit, DB permissions, e2e, a11y) |
| Accessibility | [accessibility.md](accessibility.md) | you build or restyle any screen |
| PWA (installable app) | [pwa.md](pwa.md) | you change the manifest, icons or service worker |
| Deployment on Netlify | [deployment-netlify.md](deployment-netlify.md) | you deploy, set env vars or add a scheduled job |
| Backup & restore | [backup-and-restore.md](backup-and-restore.md) | something was deleted, or before a risky migration |
| Decisions log | [decisions.md](decisions.md) | you wonder "why was it built this way?" |
| Agent team handbook | [agent-team.md](agent-team.md) | you are (or are creating) an agent in `.claude/agents` |
| Admin guide (one page, plain language) | [admin-guide.md](admin-guide.md) | you are GovernMen leadership or the technical admin |
| Leader guide (one page, plain language) | [leader-guide.md](leader-guide.md) | you lead one of the groups |

**Status (Dec 2026):** MVP steps 1–8 are built, plus events, calendar, finances, leaderboard and badges, resource center, email notifications and the Agent Console. People sign in with **access codes** (one per role, with Leader and Member codes per group) and their name; there are no accounts. Everything was verified against a local Supabase stack. A live Supabase project and Netlify site exist; see [deployment-netlify.md](deployment-netlify.md).

> "Iron sharpeneth iron; so a man sharpeneth the countenance of his friend." Proverbs 27:17
