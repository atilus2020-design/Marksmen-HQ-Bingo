# Accessibility (WCAG 2.1 AA)

Marksmen HQ is used on phones by men of all ages. Accessibility is a launch requirement, tested automatically with axe-core in light and dark mode (`tests/e2e/a11y.spec.ts`).

## Rules for every screen
1. **Color is never the only signal.** Every square has a text status in its accessible name ("Build a brand kit. Completed. Content Creation, Midyear.") and an icon; completed squares show ✓. Health badges have words ("On track"), not just color.
2. **Contrast ≥ 4.5:1** for text, ≥ 3:1 for large text and UI parts. Brand green `#27966B` on white is only 3.9:1, so approve buttons use `.btn-ok` (`#1e7a55`, 5.4:1). Status backgrounds are tuned per theme in `globals.css` (`.st-*`, `.tone-*`).
3. **Every input has a visible `<label>`** (or `sr-only` label when a visible one would repeat a row header). Placeholders are hints, not labels.
4. **Keyboard:** everything reachable with Tab; visible gold focus ring (`:focus-visible`, 3px); skip link "Skip to main content"; goal panel is a dialog that focuses its heading and closes with Escape; scrollable tables are focusable regions with a name (`tabIndex={0} role="region" aria-label`).
5. **Tap targets ≥ 44×44 px** (`min-h-tap`, `min-w-tap`). The 5×5 board stays 5×5 at 360 px; cells are compact but each is a full-cell link.
6. **No sideways scrolling at 360–390 px.** Wide tables scroll inside their own region.
7. **Motion:** celebrations (confetti, pop) are disabled under `prefers-reduced-motion`; announcements of new bingos use an `aria-live` region.
8. **Structure:** one `h1` per page (`PageHeader`), sections labelled by their headings, tables with `scope` on headers, lists for lists, `aria-current="page"` on the active nav item, `aria-pressed` on milestone and week toggles.
9. **Dark mode** (toggle in the header; respects the system setting on first visit) must pass the same contrast checks.
10. **Language:** plain words, short sentences. Error messages say what to do next.

## Checklist for a new page or component
- [ ] Runs through axe with zero serious/critical issues (add the path to `PAGES` in `a11y.spec.ts`)
- [ ] Works with keyboard only, focus order follows the visual order
- [ ] Screen reader: each control has a name and role; status changes are announced
- [ ] 360 px wide, no horizontal page scroll, targets ≥ 44 px
- [ ] Light and dark mode
- [ ] Reduced motion respected

## Known limitations
- axe catches roughly a third to a half of WCAG issues; a manual pass with VoiceOver (iOS) and TalkBack (Android) is recommended before launch.
- PDF export relies on the browser's print-to-PDF; the resulting PDF is not tagged.
