"use server";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { z } from "zod";
import { createClient } from "@/lib/supabase/server";

const email = z.string().trim().toLowerCase().email().max(200);

async function origin() {
  const h = await headers();
  return process.env.NEXT_PUBLIC_SITE_URL ?? `${h.get("x-forwarded-proto") ?? "https"}://${h.get("host")}`;
}

function safeNext(next: FormDataEntryValue | null): string {
  const n = typeof next === "string" ? next : "/";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/";
}

export async function signInWithPassword(_: unknown, form: FormData) {
  const parsed = z.object({ email, password: z.string().min(6).max(200) }).safeParse({
    email: form.get("email"),
    password: form.get("password"),
  });
  if (!parsed.success) return { error: "Enter a valid email and password." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: error.status === 429 ? "Too many attempts. Wait a minute and try again." : "Email or password is incorrect." };
  redirect(safeNext(form.get("next")));
}

export async function sendMagicLink(_: unknown, form: FormData) {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: "Enter a valid email." };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithOtp({
    email: parsed.data,
    options: { shouldCreateUser: false, emailRedirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(safeNext(form.get("next")))}` },
  });
  // Same message whether or not the account exists (no account enumeration).
  if (error && error.status === 429) return { error: "Too many requests. Please wait a minute." };
  return { ok: "If that email belongs to a Marksmen HQ account, a sign-in link is on its way." };
}

export async function sendPasswordReset(_: unknown, form: FormData) {
  const parsed = email.safeParse(form.get("email"));
  if (!parsed.success) return { error: "Enter a valid email." };
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(parsed.data, {
    redirectTo: `${await origin()}/auth/callback?next=/reset-password`,
  });
  if (error && error.status === 429) return { error: "Too many requests. Please wait a minute." };
  return { ok: "If that email has an account, a reset link is on its way." };
}

export async function updatePassword(_: unknown, form: FormData) {
  const parsed = z
    .object({ password: z.string().min(10, "Use at least 10 characters").max(200), confirm: z.string() })
    .refine((v) => v.password === v.confirm, { message: "Passwords do not match" })
    .safeParse({ password: form.get("password"), confirm: form.get("confirm") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) return { error: error.message };
  redirect("/?password=updated");
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
