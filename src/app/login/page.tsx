import type { Metadata } from "next";
import { cookies } from "next/headers";
import { Logo } from "@/components/Logo";
import { LoginForms } from "./LoginForms";

export const metadata: Metadata = { title: "Enter your code" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/";
  const savedName = (await cookies()).get("mhq_name")?.value?.slice(0, 60) ?? "";
  return (
    <main id="main" className="flex min-h-screen items-center justify-center bg-navy p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex flex-col items-center text-center text-white">
          <Logo size={64} />
          <h1 className="mt-3 font-display text-3xl font-bold uppercase tracking-wider">
            Marksmen <span className="text-gold">HQ</span>
          </h1>
          <p className="mt-1 text-sm text-white/80">Where brotherhood meets accountability</p>
        </div>
        <div className="card">
          {sp.expired && (
            <p role="alert" className="mb-3 rounded-lg p-3 text-sm tone-red">
              Your code was changed or turned off. Enter the new code from your leader.
            </p>
          )}
          {sp.inactive && <p role="alert" className="mb-3 rounded-lg p-3 text-sm tone-red">This name has been turned off. Contact leadership.</p>}
          <LoginForms next={next} savedName={savedName} />
        </div>
        <p className="mt-6 text-center text-xs italic text-white/70">“Iron sharpeneth iron.” — Proverbs 27:17</p>
      </div>
    </main>
  );
}
