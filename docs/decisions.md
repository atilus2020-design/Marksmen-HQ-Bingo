# Decisions log

Short records of choices that are not obvious from the code. Newest last.

1. **Netlify instead of Vercel.** The brief's stack section said Vercel; the ministry's own request said Netlify. Netlify won: it hosts Next.js and gives us Functions (background up to 15 min, scheduled, rate-limited) and Blobs, which the Agent Console needs. Vercel Cron → Netlify scheduled functions / pg_cron.
2. **The clickable prototype was not available** in the repository, so terminology follows the written specification exactly (squares, bingo, blackout, free space, on track / needs attention / behind, submit for review, return with note). If the prototype differs, align copy in `src/lib/bingo/types.ts` (labels) and the pages.
3. **Placeholder goals.** Only the Media Team board came with exact goals. The other four group boards and the GovernMen board are seeded with clearly placeholder goals in the right shape (22 per board, right kinds and timelines). Replace them with the real workbooks via Admin → Import goals; the GovernMen board's categories are also placeholders until its workbook is imported.
4. **Derived values are computed, not stored** (status, pace, lines, health, points, participation) in one pure TypeScript module, shared by pages, exports and tests. Only raw facts are stored. This avoids drift and makes the as-of override trivial.
5. **Security in Postgres.** RLS on every table, role helpers as `SECURITY DEFINER` functions, workflow as RPCs. No `FORCE ROW LEVEL SECURITY` (definer functions owned by the table owner must bypass RLS to work).
6. **Technical admin is enforced in SQL**, not only hidden in the UI: `is_member_of()` is false for tech, finance/evidence/participation policies exclude tech.
7. **PDF via print stylesheet** instead of `@react-pdf/renderer`: one less heavy dependency, same tables as the screen, and the browser's "Save as PDF" works on phones.
8. **Image re-encoding with `sharp`** in the server action (not a Storage hook), so EXIF/GPS never reaches storage.
9. **Agent Console = propose-only agents + human approval + GitHub Data API commit.** Agents have no shell, no network, no secrets. See [agent-console-security.md](agent-console-security.md).
10. **Background function + Blobs + polling** for agent jobs, because synchronous functions stop at 60 s and background functions cannot stream. See [agent-console-long-jobs.md](agent-console-long-jobs.md).
11. **Claude models:** agents map `opus`/`sonnet`/`haiku` to `claude-opus-5-5` / `claude-sonnet-5-5` / `claude-haiku-5-5`; adaptive thinking, high effort, server-side refusal fallbacks on.
12. **Service worker never caches pages or API data** (personal data on shared phones). Offline shows a friendly page only.
13. **Demo as-of date 2027-05-15 in the seed** so boards show realistic mid-year colors in December 2026. Must be cleared for real use.
14. **Access codes instead of accounts** (requested by the ministry, Dec 2026). The app opens to a code screen; one code per role, with Leader and Member codes per group so "own group only" still holds, then the person types a name so credit and the audit trail still name someone. Behind the scenes each name is a hidden Supabase auth user, so all RLS stayed as it was. Trade-off accepted: anyone holding a group's code can type any name. Details in [security.md](security.md#authentication).
