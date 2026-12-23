import { expect, test } from "@playwright/test";
import { dbEnabled, expectNoHorizontalScroll, login } from "./helpers";

test.skip(!dbEnabled, "needs the local Supabase test database");

test("leadership can remove an approved event from Events and the calendar; members cannot", async ({ page, browser }) => {
  const name = `Cookout ${Date.now()}`;
  await login(page, "admin");
  await page.goto("/events");
  const nameField = page.getByLabel("Event name");
  if (!(await nameField.isVisible())) await page.getByText("Propose an event", { exact: true }).click();
  await nameField.fill(name);
  await page.getByLabel("Date", { exact: true }).fill("2027-06-12");
  await page.getByRole("button", { name: "Submit proposal" }).click();
  await expect(page.getByText("Event proposal sent to leadership.")).toBeVisible();

  const card = page.locator("li.card", { hasText: name });
  await expect(card.getByText("Remove event")).toHaveCount(0); // not approved yet
  await card.getByRole("button", { name: "Approve", exact: true }).click();
  await expect(page.getByText("Event approved.")).toBeVisible();
  await page.goto("/calendar");
  await expect(page.getByRole("link", { name })).toBeVisible();

  const ctx = await browser.newContext();
  const member = await ctx.newPage();
  await login(member, "media.member");
  await member.goto("/events");
  await expect(member.getByRole("heading", { name })).toBeVisible();
  await expect(member.getByText("Remove event")).toHaveCount(0);
  await ctx.close();

  await page.goto("/events");
  await card.getByText("Remove event", { exact: true }).click();
  await expectNoHorizontalScroll(page);
  await card.getByRole("button", { name: "Yes, remove" }).click();
  await expect(page.getByText("Event removed.")).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.goto("/calendar");
  await expect(page.getByRole("link", { name })).toHaveCount(0);
});
