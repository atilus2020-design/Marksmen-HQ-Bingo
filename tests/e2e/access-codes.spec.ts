import { expect, test } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";
import { dbEnabled, login } from "./helpers";

const service = () => createClient(process.env.SUPABASE_TEST_URL!, process.env.SUPABASE_TEST_SERVICE_KEY!, { auth: { persistSession: false } });
const codeOf = async (label: string) => (await service().from("access_codes").select("id, code").eq("label", label).single()).data as { id: string; code: string };

test.skip(!dbEnabled, "needs the local Supabase stack");

test("the site opens to the code screen, and a wrong code is refused", async ({ page }) => {
  await page.context().clearCookies();
  await page.goto("/boards");
  await expect(page).toHaveURL(/\/login/);
  await page.getByLabel("Access code").fill("WRONG-CODE");
  await page.getByLabel("Your name").fill("Visitor");
  await page.getByRole("button", { name: "Enter Marksmen HQ" }).click();
  await expect(page.getByText("That code didn't work")).toBeVisible();
});

test("a new man enters with the Media Member code and his name; he gets member access to Media only", async ({ page }) => {
  const media = await codeOf("Media Member");
  const name = `Newman ${Date.now() % 100000}`;
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Access code").fill(`${media.code.slice(0, 4)}-${media.code.slice(4)}`.toLowerCase());
  await page.getByLabel("Your name").fill(name);
  await page.getByRole("button", { name: "Enter Marksmen HQ" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
  await expect(page.getByText(name.split(" ")[0]).first()).toBeVisible();

  const { data: prof } = await service().from("profiles").select("id, role").eq("full_name", name).single();
  expect(prof!.role).toBe("member");
  await page.goto("/admin");
  await expect(page).not.toHaveURL(/\/admin/);

  // The name is remembered on this device.
  await page.context().clearCookies({ name: /sb-/ });
  await page.goto("/login");
  await expect(page.getByLabel("Your name")).toHaveValue(name);
  await service().auth.admin.deleteUser((await service().from("profiles").select("user_id").eq("id", prof!.id).single()).data!.user_id);
});

test("when leadership changes a code, people who used the old one must enter the new one", async ({ browser }) => {
  const member = await browser.newPage();
  await login(member, "grounds.member");
  await member.goto("/boards");
  await expect(member).toHaveURL(/\/boards/);

  const admin = await browser.newPage();
  await login(admin, "admin");
  await admin.goto("/admin?tab=users");
  const card = admin.getByRole("listitem").filter({ hasText: "Grounds Member" });
  await card.getByRole("button", { name: "Change code" }).click();
  await expect(admin.getByRole("status").or(admin.getByText("New code saved")).first()).toContainText("New code saved");

  await member.goto("/boards");
  // Changing the code ends their sessions in the database, so they land on the code screen.
  await expect(member).toHaveURL(/\/login/);
  await login(member, "grounds.member"); // helper reads the new code
  await member.goto("/boards");
  await expect(member).toHaveURL(/\/boards/);
});
