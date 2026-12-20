/** Automated WCAG 2.1 A/AA checks with axe on the main pages, at phone width, light and dark. */
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { dbEnabled, login } from "./helpers";

test.skip(!dbEnabled, "Needs the local Supabase stack.");

const PAGES = ["/", "/boards", "/assignments", "/command-center", "/my-group", "/reports", "/events", "/calendar", "/finances", "/leaderboard", "/members", "/resources", "/notifications", "/admin", "/agents"];

test("login page has no serious accessibility violations", async ({ page }) => {
  await page.goto("/login");
  const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  expect(r.violations.filter((v) => ["serious", "critical"].includes(v.impact ?? "")).map((v) => `${v.id}: ${v.help}`)).toEqual([]);
});

for (const theme of ["light", "dark"] as const) {
  test(`main pages have no serious accessibility violations (${theme})`, async ({ page }) => {
    await login(page, "admin");
    await page.evaluate((t) => localStorage.setItem("theme", t), theme);
    const failures: string[] = [];
    for (const path of PAGES) {
      await page.goto(path);
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      for (const v of r.violations.filter((x) => ["serious", "critical"].includes(x.impact ?? "")))
        failures.push(`${path} ${v.id}: ${v.help} (${v.nodes.slice(0, 2).map((n) => n.target.join(" ")).join(" | ")})`);
    }
    expect(failures).toEqual([]);
  });
}

test("goal panel is keyboard reachable and closes with Escape", async ({ page }) => {
  await login(page, "media.member");
  await page.goto("/boards?group=Media");
  const square = page.getByRole("link", { name: /3 Chase Hayes commercials/ });
  await square.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  // Focus moves into the panel once it is ready for the keyboard.
  await expect.poll(() => page.evaluate(() => !!document.activeElement?.closest("[role=dialog]"))).toBe(true);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
});
