# Bingo rules and calculations

All of this is implemented once, as pure functions, in `src/lib/bingo/calc.ts` (types in `types.ts`) and covered by `tests/unit/calc.test.ts`. UI, exports and dashboards call these functions; nothing derived is stored in the database.

## Board
- 5×5 = **25 squares: 22 goals + 3 free spaces**. Default free cells (row,col): (3,5), (5,3), (5,5). Configurable per board (Admin → Groups & boards).
- **Columns** = the group's 5 categories. **Rows** = timelines:

| Row | Timeline | Deadline |
|---|---|---|
| 1 | Annual (6–12 months) | Dec 31 |
| 2 | Midyear (3–6 months) | Jun 30 |
| 3 | First quarter (3 months) | Mar 31 |
| 4 | Weekly (recurring) | 52 weeks |
| 5 | Monthly (recurring) | 12 months |

- A square is **marked** when it is free or its goal is **approved**. `detectBingoLines` checks all **12 lines** (5 rows, 5 columns, 2 diagonals). Completed lines get a gold outline; a new bingo triggers a celebration (respects `prefers-reduced-motion`).
- **Completion is always out of 22.** Free spaces count toward bingo, never toward completion. **Blackout** = all 22 approved.

## Square status (one function: `deriveStatus`)
| Color | Status | Rule |
|---|---|---|
| Gray | free | free cell |
| Green | completed | workflow status `approved` |
| Purple | submitted | workflow status `submitted` |
| Red | behind | one-time goal past its deadline and not approved; or recurring goal below pace |
| Yellow | in progress | any progress (milestone, counter, period logged) |
| Blue | upcoming | none of the above; for recurring goals also "no period elapsed yet" |

Every color is paired with a text label and an icon (✓ for completed). Color is never the only signal.

## Goal kinds and progress
- **checklist**: named milestones (e.g. Commercial 1/2/3). Target 1 → default steps *Plan approved / Work completed / Evidence uploaded*. Progress = done / total.
- **counter**: numeric target (500 plates, $1,500). Entries add amounts with notes; `goals.counter_value` is kept in sync by a trigger from `goal_counter_entries`.
- **weekly / monthly**: each period (week 1–52, month 1–12) logged **at most once** (unique index) with who, when, note and attendance. Logging one week never completes the square.

## Recurring pace
- Thresholds per year: **weekly 48 of 52**, **monthly 10 of 12** (`years.weekly_target`, `monthly_target`).
- `elapsed` = whole weeks (floor(days since Jan 1 / 7), clamped 0–52) or whole months completed before the as-of date. Before the year → 0; after the year → total.
- `expected = threshold × elapsed / total`. **On pace** if `done ≥ floor(expected)`.
- **Unreachable** if `done + (total − elapsed) < threshold`.
- **Submittable** when `done ≥ threshold`. Future periods cannot be logged.

## Group health (goals currently due, not the share of the year)
- **Due** = one-time goals whose deadline has passed + recurring goals with ≥1 elapsed period.
- A due goal is **met** if approved, or (recurring) on pace.
- `score = met / due`. **On track ≥ 70%**, **Needs attention ≥ 40%**, **Behind < 40%** (`years.on_track_pct`, `attention_pct`). Nothing due → **Not started**.
- Annual progress (approved / 22) is shown separately.

## Points, participation, badges
- **Group points** = 10 × approved goals + 25 × bingos + 1 × recurring logs (configurable per year). Groups are ranked; individuals are **never ranked**, only recognized (monthly MVP, "faithful contributors").
- **Participation** (30-day window, inclusive of the as-of day): share of a group's members with at least one contribution (log, milestone, counter entry, evidence, comment, report). Visible to admins (all), leaders (own groups) and each man (himself). Never to the technical admin.
- **Group badges** (computed): First Strike (first bingo), Kingdom Impact (all Impact-category goals approved), Consistency Champion (all recurring squares on pace), Blackout Champion (22/22), Iron Sharpens Iron (helped another group's approved event). **Innovation Award** is granted manually by admins.
- **Individual badges**: First Step (1st contribution), Stepped Up (volunteered), Faithful Servant (15+ contributions), Shepherd (leads a group).

## Workflow
active → (leader/admin) **submit** when target met → submitted → (admin) **approve** → approved, or **return** with a required note → returned (editable again). Admin can **reopen** an approved goal. Goals are locked while submitted/approved. All transitions are RPCs that write `goal_reviews`, notify the right people and are audited.
