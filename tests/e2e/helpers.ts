import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

export const PASSWORD = "Marksmen-Sample-2027!";

export async function login(page: Page, who: string) {
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Email").first().fill(`${who}@sample.marksmen.test`);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** No sideways scrolling at phone width. */
export async function expectNoHorizontalScroll(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "page scrolls sideways").toBeLessThanOrEqual(cw + 1);
}

const service = () => createClient(process.env.SUPABASE_TEST_URL!, process.env.SUPABASE_TEST_SERVICE_KEY!, { auth: { persistSession: false } });
export const dbEnabled = Boolean(process.env.SUPABASE_TEST_URL && process.env.SUPABASE_TEST_SERVICE_KEY);

/** Looks up a goal id by board short name and square (test setup only). */
export async function goalId(group: string, row: number, col: number): Promise<string> {
  const { data, error } = await service()
    .from("goals")
    .select("id, boards!inner(groups!inner(short_name))")
    .eq("row", row)
    .eq("col", col)
    .eq("boards.groups.short_name", group)
    .single();
  if (error) throw error;
  return data.id as string;
}
