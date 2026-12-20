import { expect, type Page } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const service = () => createClient(process.env.SUPABASE_TEST_URL!, process.env.SUPABASE_TEST_SERVICE_KEY!, { auth: { persistSession: false } });
export const dbEnabled = Boolean(process.env.SUPABASE_TEST_URL && process.env.SUPABASE_TEST_SERVICE_KEY);

/**
 * Signs in like a real person: the access code for the sample person's role and group,
 * then their sample name. The code is looked up with the service key (codes are random per database).
 */
export async function login(page: Page, who: string) {
  const { data, error } = await service()
    .from("profiles")
    .select("full_name, access_codes!profiles_access_code_id_fkey(code)")
    .eq("email", `${who}@sample.marksmen.test`)
    .single();
  if (error) throw error;
  const code = (data.access_codes as unknown as { code: string }).code;
  await page.context().clearCookies();
  await page.goto("/login");
  await page.getByLabel("Access code").fill(code);
  await page.getByLabel("Your name").fill(data.full_name as string);
  await page.getByRole("button", { name: "Enter Marksmen HQ" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/login"));
}

/** No sideways scrolling at phone width. */
export async function expectNoHorizontalScroll(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "page scrolls sideways").toBeLessThanOrEqual(cw + 1);
}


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
