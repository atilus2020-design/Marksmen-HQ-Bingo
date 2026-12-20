/**
 * Launch acceptance tests (spec §13). Each test is named after the numbered criterion.
 * 5, 6 and 7 are pure calculation rules: proven exhaustively in tests/unit/calc.test.ts;
 * here we check the UI reflects them. 10 (direct API) is proven in tests/db/permissions.test.ts.
 */
import { expect, test } from "@playwright/test";
import { dbEnabled, expectNoHorizontalScroll, goalId, login } from "./helpers";

test.skip(!dbEnabled, "Set SUPABASE_TEST_URL and SUPABASE_TEST_SERVICE_KEY (local Supabase) to run e2e tests.");

test("1. a member can log in and see their assignments", async ({ page }) => {
  await login(page, "media.member");
  await page.goto("/assignments");
  await expect(page.getByRole("heading", { name: "My Assignments" })).toBeVisible();
  await expect(page.getByText("3 Chase Hayes commercials").first()).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("2–4. leader records progress, uploads evidence, submits; admin approves; square turns green everywhere", async ({ page }) => {
  const id = await goalId("Food", 1, 1);
  await login(page, "food.leader");
  await page.goto(`/boards?group=Food&goal=${id}`);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Hold 2 kitchen planning summits" })).toBeVisible();

  // Record progress: tick both milestones.
  for (let i = 0; i < 2; i++) {
    await dialog.locator('button[aria-pressed="false"]').first().click();
    await page.waitForLoadState("networkidle");
  }
  await expect(dialog.locator('button[aria-pressed="true"]')).toHaveCount(2);

  // Evidence upload (a tiny text document).
  await dialog.getByLabel("Upload photo, video or document").setInputFiles({ name: "sign-in-sheet.txt", mimeType: "text/plain", buffer: Buffer.from("Summit 1: 9 men\nSummit 2: 11 men") });
  await dialog.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(page.getByRole("dialog").getByText("sign-in-sheet.txt")).toBeVisible();

  // Submit for review → purple.
  await page.getByRole("dialog").getByRole("button", { name: "Submit for review" }).click();
  await expect(page.getByRole("dialog").getByText("Submitted for review").first()).toBeVisible();
  await expectNoHorizontalScroll(page);

  // Leadership approves.
  await login(page, "admin");
  await page.goto("/command-center");
  const before = await page.getByText(/Goals completed/i).first().locator("..").innerText();
  await page.goto(`/boards?group=Food&goal=${id}`);
  await page.getByRole("dialog").getByRole("button", { name: "✓ Approve" }).click();
  await expect(page.getByRole("dialog").getByText("Completed").first()).toBeVisible();

  // Board square is green (completed) with a text status, and dashboards updated.
  await page.goto("/boards?group=Food");
  await expect(page.getByRole("link", { name: /Hold 2 kitchen planning summits\. Completed\./ })).toBeVisible();
  await page.goto("/command-center");
  const after = await page.getByText(/Goals completed/i).first().locator("..").innerText();
  expect(after).not.toEqual(before);
});

test("3. leadership can return a submitted goal with a note", async ({ page }) => {
  const id = await goalId("Evangelism", 3, 1); // seeded as submitted
  await login(page, "admin");
  await page.goto(`/boards?group=Evangelism&goal=${id}`);
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel(/review note/i).fill("Please add the attendance count.");
  await dialog.getByRole("button", { name: "Return with note" }).click();
  await expect(page.getByRole("dialog").getByText("Please add the attendance count.").first()).toBeVisible();
});

test("5–6. bingo lines and completion out of 22 are shown on the board", async ({ page }) => {
  await login(page, "media.member");
  await page.goto("/boards?group=Media");
  await expect(page.getByText(/\/22/).first()).toBeVisible();
  await expect(page.getByText("Bingos", { exact: true })).toBeVisible();
  await expect(page.getByRole("img", { name: "Free space" })).toHaveCount(3);
  await expectNoHorizontalScroll(page);
});

test("7. weekly goal shows a 52-week grid with pace, and one week does not complete it", async ({ page }) => {
  const id = await goalId("Media", 4, 1);
  await login(page, "media.leader");
  await page.goto(`/boards?group=Media&goal=${id}`);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("button", { name: /^Week 1:/ })).toBeVisible();
  await expect(dialog.getByRole("button", { name: /^Week 52:/ })).toBeVisible();
  await expect(dialog.getByText(/of 48/).first()).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Submit for review" })).toBeDisabled();
});

test("8. leadership sees which groups are behind, based on goals due", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/command-center");
  await expect(page.getByRole("heading", { name: /groups by health|on pace/i }).first()).toBeVisible();
  await expect(page.getByText(/On track|Needs attention|Behind|Not started/).first()).toBeVisible();
  await expectNoHorizontalScroll(page);
});

test("9. leaders submit event proposals; members can only suggest", async ({ page }) => {
  await login(page, "media.member");
  await page.goto("/events");
  await page.getByText("Suggest an event idea").click();
  await expect(page.getByRole("button", { name: "Send suggestion" })).toBeVisible();
  await expect(page.getByRole("button", { name: /submit proposal/i })).toHaveCount(0);

  await login(page, "media.leader");
  await page.goto("/events");
  await page.getByText("Propose an event").click();
  await expect(page.getByRole("button", { name: "Submit proposal" })).toBeVisible();
});

test("10. a member of one group gets no edit controls on another group's goal", async ({ page }) => {
  const id = await goalId("Food", 1, 2);
  await login(page, "media.member");
  await page.goto(`/boards?group=Food&goal=${id}`);
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Launch 4 signature dishes" })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Submit for review" })).toHaveCount(0);
  await expect(dialog.getByRole("button", { name: "Upload" })).toHaveCount(0);
  for (const b of await dialog.locator("button[aria-pressed]").all()) await expect(b).toBeDisabled();
});

test("12. leadership exports Excel and PDF, and can view previous years", async ({ page }) => {
  await login(page, "admin");
  await page.goto("/reports");
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /excel/i }).first().click()]);
  expect(download.suggestedFilename()).toMatch(/\.xlsx$/);
  await page.goto("/reports/print");
  await expect(page.getByRole("heading").first()).toBeVisible();

  // Create next year from the template, then the 2027 records stay viewable via the year picker.
  await page.goto("/admin?tab=years");
  await page.getByLabel("New year").fill("2028");
  await page.getByRole("button", { name: "Create year" }).click();
  await expect(page.getByText(/2028 boards created/)).toBeVisible();
  await page.goto("/reports?year=2027");
  await expect(page.getByLabel("Year")).toHaveValue("2027");
  await expect(page.getByText("2027 performance", { exact: false })).toBeVisible();
});

test("tech admin cannot open finances or the audit log", async ({ page }) => {
  await login(page, "tech");
  await page.goto("/finances");
  await expect(page).not.toHaveURL(/\/finances/);
  await page.goto("/admin?tab=audit");
  await expect(page.getByRole("heading", { name: "Audit log" })).toHaveCount(0);
});
