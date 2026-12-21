import Link from "next/link";
import { Logo } from "@/components/Logo";
import { BottomNav, Nav, type NavItem } from "@/components/Nav";
import { ThemeToggle } from "@/components/ThemeToggle";
import { getSupabase, getYear, requireViewer } from "@/lib/data";
import { supabaseConfigured } from "@/lib/supabase/server";
import { signOut } from "@/app/actions/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  if (!supabaseConfigured()) {
    // Names only, never values. "In this build" = baked in when Netlify built the site;
    // "on the server now" = what Netlify passes at run time. Different answers mean: rebuild.
    const env = process.env as Record<string, string | undefined>;
    const checks = [
      ["NEXT_PUBLIC_SUPABASE_URL", Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL), Boolean(env["NEXT_PUBLIC_SUPABASE_URL"])],
      ["NEXT_PUBLIC_SUPABASE_ANON_KEY", Boolean(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY), Boolean(env["NEXT_PUBLIC_SUPABASE_ANON_KEY"])],
      ["SUPABASE_SERVICE_ROLE_KEY", null, Boolean(env["SUPABASE_SERVICE_ROLE_KEY"])],
    ] as const;
    return (
      <main id="main" className="mx-auto max-w-xl p-6">
        <h1 className="h1">Setup needed</h1>
        <p className="mt-2">The site can&apos;t find its Supabase settings. Add them in Netlify → Site configuration → Environment variables, then Deploys → Trigger deploy → Clear cache and deploy site.</p>
        <table className="table mt-4 text-sm">
          <thead><tr><th scope="col">Setting</th><th scope="col">In this build</th><th scope="col">On the server now</th></tr></thead>
          <tbody>
            {checks.map(([name, built, now]) => (
              <tr key={name}>
                <td className="break-all font-mono">{name}</td>
                <td>{built === null ? "n/a" : built ? "✓ found" : "✗ missing"}</td>
                <td>{now ? "✓ found" : "✗ missing"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </main>
    );
  }
  const viewer = await requireViewer();
  const supabase = await getSupabase();
  const [{ count: unread }, year] = await Promise.all([
    supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null),
    getYear(),
  ]);

  const items: NavItem[] = [
    { href: "/", label: "Home" },
    { href: "/boards", label: "Bingo Boards" },
    { href: "/assignments", label: "My Assignments" },
    { href: "/command-center", label: "Command Center" },
    ...(viewer.memberOf.length ? [{ href: "/my-group", label: "My Group" }] : []),
    { href: "/reports", label: "Reports" },
    { href: "/events", label: "Events" },
    { href: "/calendar", label: "Calendar" },
    ...(!viewer.isTech ? [{ href: "/finances", label: "Finances" }] : []),
    { href: "/leaderboard", label: "Leaderboard" },
    { href: "/members", label: "Members" },
    { href: "/resources", label: "Resources" },
    { href: "/notifications", label: "Notifications", badge: unread ?? 0 },
    ...(viewer.isAdmin || viewer.isTech ? [{ href: "/admin", label: "Admin" }] : []),
    ...(viewer.isAdmin || viewer.isTech ? [{ href: "/agents", label: "Agent Console" }] : []),
  ];

  return (
    <div className="flex min-h-screen flex-col pb-[60px] lg:pb-0">
      <header className="no-print relative bg-navy text-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-3 py-2">
          <Link href="/" className="flex min-h-tap items-center gap-2 font-display text-xl font-bold uppercase tracking-wider">
            <Logo />
            <span>
              Marksmen <span className="text-gold">HQ</span>
            </span>
          </Link>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <form action={signOut}>
              <button className="btn whitespace-nowrap px-2 text-xs text-white/90" type="submit">Sign out</button>
            </form>
            <Nav items={items} variant="mobile" />
          </div>
        </div>
        <div className="mx-auto hidden max-w-7xl px-3 pb-2 lg:block">
          <Nav items={items} variant="desktop" />
        </div>
        {year?.as_of_override && (
          <p className="bg-gold px-3 py-1 text-center text-xs font-semibold text-navy-900">
            Demo/testing mode: calculations use the as-of date {year.as_of_override}. Leadership can clear it in Admin Settings.
          </p>
        )}
      </header>
      <main id="main" className="mx-auto w-full max-w-7xl flex-1 px-3 py-4 sm:px-4">
        {children}
      </main>
      <footer className="no-print border-t px-4 py-6 text-center text-sm muted" style={{ borderColor: "var(--border)" }}>
        <p className="italic">“Iron sharpeneth iron; so a man sharpeneth the countenance of his friend.” — Proverbs 27:17</p>
        <p className="mt-1 text-xs">Marksmen Ministry · The Ark Church of God</p>
      </footer>
      <BottomNav
        items={[
          { href: "/", label: "Home" },
          { href: "/boards", label: "Boards" },
          { href: "/assignments", label: "Mine" },
          { href: "/command-center", label: "Command" },
        ]}
      />
    </div>
  );
}
