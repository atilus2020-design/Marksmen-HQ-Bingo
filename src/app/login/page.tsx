import type { Metadata } from "next";
import { Logo } from "@/components/Logo";
import { LoginForms } from "./LoginForms";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/";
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
          {sp.error === "link" && <p role="alert" className="mb-3 rounded-lg p-3 text-sm tone-red">That link expired. Request a new one.</p>}
          {sp.inactive && <p role="alert" className="mb-3 rounded-lg p-3 text-sm tone-red">This account is inactive. Contact leadership.</p>}
          <LoginForms next={next} />
        </div>
        <p className="mt-6 text-center text-xs italic text-white/70">“Iron sharpeneth iron.” — Proverbs 27:17</p>
      </div>
    </main>
  );
}
