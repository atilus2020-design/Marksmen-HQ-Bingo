import { expect, test } from "@playwright/test";
import { dbEnabled, expectNoHorizontalScroll, login } from "./helpers";

test.skip(!dbEnabled, "Set SUPABASE_TEST_URL and SUPABASE_TEST_SERVICE_KEY (local Supabase) to run e2e tests.");

test("leadership can post, pin, unpin and delete an announcement; members only read", async ({ page, browser }) => {
  const title = `Men's breakfast ${Date.now()}`;
  await login(page, "admin");

  await page.goto("/");
  await page.getByRole("link", { name: "+ Post announcement" }).click();
  await expect(page).toHaveURL(/tab=recognition/);
  await page.getByLabel("Title").fill(title);
  await page.getByLabel("Message").fill("Saturday 8 AM in the fellowship hall.");
  await page.getByRole("button", { name: "Post", exact: true }).click();
  await expect(page.getByText("Announcement posted.")).toBeVisible();

  await page.goto("/");
  const item = page.locator("li", { hasText: title });
  await expect(item).toBeVisible();
  await item.getByRole("button", { name: `Pin announcement: ${title}` }).click();
  await expect(page.getByText("Announcement pinned.")).toBeVisible();
  await expect(page.locator("li", { hasText: title }).getByText(`📌 ${title}`)).toBeVisible();
  await page.locator("li", { hasText: title }).getByRole("button", { name: `Unpin announcement: ${title}` }).click();
  await expect(page.getByText("Announcement unpinned.")).toBeVisible();

  // A member sees the announcement but no controls.
  const ctx = await browser.newContext();
  const member = await ctx.newPage();
  await login(member, "media.member");
  await member.goto("/");
  await expect(member.getByText(title)).toBeVisible();
  await expect(member.getByRole("link", { name: "+ Post announcement" })).toHaveCount(0);
  await expect(member.getByText("Delete", { exact: true })).toHaveCount(0);
  await ctx.close();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expectNoHorizontalScroll(page);
  await page.locator("li", { hasText: title }).getByText("Delete", { exact: true }).click();
  await page.locator("li", { hasText: title }).getByRole("button", { name: "Yes, delete" }).click();
  await expect(page.getByText("Announcement deleted.")).toBeVisible();
  await expect(page.getByText(title)).toHaveCount(0);
});
