"use server";
import { createHash, randomBytes } from "node:crypto";
import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { z } from "zod";
import { createClient, createServiceClient } from "@/lib/supabase/server";

export type CodeState = { error?: string } | undefined;

function safeNext(next: FormDataEntryValue | null): string {
  const n = typeof next === "string" ? next : "/";
  return n.startsWith("/") && !n.startsWith("//") ? n : "/";
}

/** A hash of the caller's address, so attempts can be rate-limited without storing IPs. */
async function ipHash(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-nf-client-connection-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? h.get("x-real-ip") ?? "unknown";
  return createHash("sha256").update(`marksmen-code:${ip}`).digest("hex");
}

const schema = z.object({
  code: z.string().trim().min(4, "Enter your access code.").max(40, "That code is too long."),
  name: z
    .string()
    .trim()
    .min(2, "Enter your name (at least 2 letters).")
    .max(60, "Use 60 characters or fewer for your name.")
    .regex(/^[\p{L}\p{M}\p{N}' .()-]+$/u, "Use letters and numbers only for your name."),
});

/**
 * Signs a person in with an access code and their name.
 * The code decides the role and group. The name picks (or creates) their own profile under
 * that code, so their progress is credited to them. The person never sees an account.
 */
export async function enterWithCode(_: CodeState, form: FormData): Promise<CodeState> {
  const parsed = schema.safeParse({ code: form.get("code"), name: form.get("name") });
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const name = parsed.data.name.replace(/\s+/g, " ");

  let service;
  try {
    service = createServiceClient();
  } catch {
    return { error: "Sign-in is not set up yet (missing server key). Ask your technical admin." };
  }

  const { data: codes, error: codeError } = await service.rpc("redeem_access_code", { p_code: parsed.data.code, p_ip_hash: await ipHash() });
  if (codeError) {
    return {
      error: codeError.message.includes("rate_limited")
        ? "Too many wrong codes. Wait 15 minutes and try again."
        : "Something went wrong. Try again in a moment.",
    };
  }
  const code = (codes as { id: string | null }[] | null)?.[0];
  if (!code?.id) return { error: "That code didn't work. Check it with your group leader." };

  const { data: ids, error: idError } = await service.rpc("code_identity", { p_code: code.id, p_name: name });
  if (idError) {
    return { error: idError.message.includes("inactive") ? "That name has been turned off. Contact leadership." : "Something went wrong. Try again in a moment." };
  }
  const who = (ids as { user_id: string; email: string }[] | null)?.[0];
  if (!who) return { error: "Something went wrong. Try again in a moment." };

  // One-time password known only to this request, then a normal session cookie.
  const password = randomBytes(32).toString("base64url");
  const { error: pwError } = await service.auth.admin.updateUserById(who.user_id, { password });
  if (pwError) return { error: "Something went wrong. Try again in a moment." };
  const supabase = await createClient();
  const { error: signInError } = await supabase.auth.signInWithPassword({ email: who.email, password });
  if (signInError) return { error: signInError.status === 429 ? "Too many tries. Wait a minute and try again." : "Something went wrong. Try again in a moment." };

  // Remember the name on this device so it is filled in next time (not a secret).
  (await cookies()).set("mhq_name", name, { httpOnly: false, sameSite: "lax", secure: true, maxAge: 60 * 60 * 24 * 365, path: "/" });
  redirect(safeNext(form.get("next")));
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect("/login");
}
