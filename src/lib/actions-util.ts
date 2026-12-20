import "server-only";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

/** Only allow same-site relative return paths. */
export function safeBack(v: FormDataEntryValue | null, fallback = "/boards"): string {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") ? s : fallback;
}

function withParam(url: string, key: string, value: string): string {
  const [path, query = ""] = url.split("?");
  const sp = new URLSearchParams(query);
  sp.delete("msg");
  sp.delete("err");
  sp.set(key, value);
  return `${path}?${sp.toString()}`;
}

/** Revalidate every dashboard (approval must update all of them) and go back with a flash message. */
export function done(back: string, msg: string): never {
  revalidatePath("/", "layout");
  redirect(withParam(back, "msg", msg));
}

export function fail(back: string, err: string): never {
  redirect(withParam(back, "err", err));
}

/** Map Postgres/PostgREST errors to friendly text. Never leak internals. */
export function friendly(e: { code?: string; message?: string } | null | undefined): string {
  if (!e) return "Something went wrong.";
  if (e.code === "42501") return e.message && !/row-level security/i.test(e.message) ? e.message : "You don't have permission to do that.";
  if (e.code === "23505") return "That was already recorded.";
  if (e.code === "22023" || e.code === "P0002") return e.message ?? "Invalid request.";
  return "Something went wrong. Please try again.";
}
