# Testing

| Layer | Tool | Where | What it proves | Count |
|---|---|---|---|---|
| Unit | Vitest | `tests/unit/calc.test.ts` | status derivation, pace math (year boundaries, leap year, historical years, as-of override), bingo lines (rows, columns, both diagonals, custom free cells), completion out of 22, health score, points, participation, badges | 44 |
| Unit | Vitest | `tests/unit/import.test.ts` | Excel import parsing (aliases, dates, defaults, errors, duplicates) | 3 |
| Unit | Vitest | `tests/unit/agent-*.test.ts` | Agent Console path allow-list, secret scanner, model mapping, password gate/session/CSRF/HMAC, diff | 16 |
| Database permissions | Vitest + supabase-js | `tests/db/permissions.test.ts` | **Direct API calls** as sample users: cross-group writes to goals, logs, evidence, reports, finances fail; tech can't read finances/evidence/participation; members can't approve; forged reviews/audit rows rejected | 20 |
| End-to-end | Playwright (390×844) | `tests/e2e/acceptance.spec.ts` | launch acceptance tests 1–12 through the real UI | 10 |
| Accessibility | Playwright + axe-core | `tests/e2e/a11y.spec.ts` | WCAG 2.1 A/AA rules on login + 15 pages in light **and** dark mode; keyboard open/close of the goal panel | 4 |

Latest run (local Supabase, production build): **83/83 Vitest**, **14/14 Playwright**, `tsc` and ESLint clean.

## Running
```bash
npm install
npm run test:unit            # fast, no database needed
```
Database and browser tests need the local Supabase stack (Docker):
```bash
npx supabase start           # first time downloads images
npm run db:reset             # migrations + seed; run before every DB/e2e run (tests change data)
export SUPABASE_TEST_URL=http://127.0.0.1:54321
export SUPABASE_TEST_ANON_KEY=<anon key from `npx supabase status`>
export SUPABASE_TEST_SERVICE_KEY=<service_role key from `npx supabase status`>
npm run test:db
npm run build && npm start   # app on :3000 with .env.local pointing at local Supabase
npm run test:e2e             # in a second terminal (Playwright, --trace off)
```
DB and e2e suites **skip themselves** when those variables are missing, so `npm test` is safe anywhere. Set `PW_CHROMIUM_PATH` to use a preinstalled Chromium instead of `npx playwright install chromium`.

## Acceptance tests map (spec §13)
| # | Criterion | Proven by |
|---|---|---|
| 1 | Member logs in, sees assignments | e2e 1 |
| 2 | Leader records progress, submits evidence | e2e 2–4 (milestones + file upload) |
| 3 | Leadership approves or returns | e2e 2–4 (approve), e2e 3 (return with note) |
| 4 | Approval turns the square green and updates dashboards | e2e 2–4 (board label "Completed", Command Center count changes) |
| 5 | Rows, columns, both diagonals detected with free spaces | unit `detectBingoLines` + e2e 5–6 |
| 6 | Free spaces count for bingo, not completion (out of 22) | unit `summarizeBoard` + e2e 5–6 (3 free cells, "/22") |
| 7 | Weekly 48/52, monthly 10/12 pace; one week never completes | unit pace tests + e2e 7 (52-week grid, submit disabled) |
| 8 | Leadership sees who is behind, based on goals due | unit `groupHealth` + e2e 8 |
| 9 | Leaders propose events; members only suggest | e2e 9 + DB policy |
| 10 | No cross-group changes, UI and API | e2e 10 (UI) + `tests/db/permissions.test.ts` (API) |
| 11 | Works at 390×844 | every e2e test runs at 390×844 and asserts no sideways scroll |
| 12 | Excel/PDF exports, previous years viewable | e2e 12 (xlsx download, print page, create 2028 then view 2027) |

## Writing tests: rules for agents
- New calculation → pure function in `src/lib/bingo/calc.ts` + unit tests first. Include boundary dates (Jan 1, Dec 31, leap years) and the as-of override.
- New table or policy → add a cross-group "cannot" test in `tests/db/permissions.test.ts`, calling the API directly as the wrong user.
- New page → add it to `PAGES` in `tests/e2e/a11y.spec.ts`; add an e2e flow if it has a form.
- Use accessible locators (`getByRole`, `getByLabel`). If a test can't find an element by role/label, fix the markup, not the test.
- Never skip or loosen a failing test to get green. Reset the DB before DB/e2e runs.

## Not yet automated
- No CI workflow is committed (pushing workflow files needs a token with the Workflows permission, which the Agent Console deliberately lacks). Suggested GitHub Actions job: `npm ci && npm run typecheck && npm run lint && npm run test:unit && npm run build`, plus a second job that runs `supabase start`, `db reset`, `test:db` and `test:e2e`.
- Manual check on real iPhone/Android devices (install to home screen, camera upload).
- Load testing is unnecessary at ministry scale (tens of users).
