// Regression: Approve / Return / Reject must tell the server which button was
// pressed. They once reached it with no decision and showed "Invalid review."
import { expect, test } from "@playwright/test";
import { dbEnabled, login } from "./helpers";

test.skip(!dbEnabled, "needs the local Supabase test database");

test("leadership can return an event proposal and decide a pending finance entry", async ({ page }) => {
  await login(page, "admin");

  await page.goto("/events");
  await page.getByRole("button", { name: "Return", exact: true }).first().click();
  await expect(page).toHaveURL(/msg=Event\+returned/);

  await page.goto("/finances");
  await page.getByRole("button", { name: "Approve", exact: true }).first().click();
  await expect(page).toHaveURL(/msg=Entry\+approved/);
  await page.getByRole("button", { name: "Reject", exact: true }).first().click();
  await expect(page).toHaveURL(/msg=Entry\+rejected/);
});
