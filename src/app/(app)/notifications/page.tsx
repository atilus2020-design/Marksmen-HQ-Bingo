import type { Metadata } from "next";
import Link from "next/link";
import { Empty, Flash, PageHeader } from "@/components/ui";
import { fmtDate, getSupabase, requireViewer } from "@/lib/data";
import { markAllRead } from "@/app/actions/ministry";

export const metadata: Metadata = { title: "Notifications" };

const KIND_ICON: Record<string, string> = {
  approval_needed: "⏳", goal_approved: "✅", goal_returned: "↩️", report_due: "📝", behind: "⚠️", assignment: "🎯", help_request: "🤝",
  event_proposed: "📅", event_suggested: "💡", event_approved: "✅", event_returned: "↩️", event_rejected: "✖️", event_completed: "🏁", finance_pending: "💵", proposal_decided: "📋",
};

export default async function NotificationsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const viewer = await requireViewer();
  const supabase = await getSupabase();
  const { data } = await supabase.from("notifications").select("*").eq("recipient_id", viewer.profile.id).order("created_at", { ascending: false }).limit(100);
  const list = (data ?? []) as { id: string; kind: string; title: string; link: string | null; read_at: string | null; created_at: string }[];
  const unread = list.filter((n) => !n.read_at).length;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Notifications"
        subtitle={unread ? `${unread} unread` : "You're all caught up."}
        actions={unread > 0 && (
          <form action={markAllRead}><input type="hidden" name="back" value="/notifications" /><button className="btn-ghost">Mark all read</button></form>
        )}
      />
      <Flash message={sp.msg} />
      {list.length === 0 && <Empty>No notifications yet. Approvals, returned items, reports due and help requests show up here (and by email).</Empty>}
      <ul className="space-y-2">
        {list.map((n) => (
          <li key={n.id} className={`card flex items-start gap-3 ${n.read_at ? "opacity-75" : "border-l-4 border-gold"}`}>
            <span aria-hidden="true" className="text-xl">{KIND_ICON[n.kind] ?? "🔔"}</span>
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{!n.read_at && <span className="sr-only">Unread: </span>}{n.link ? <Link className="underline" href={n.link}>{n.title}</Link> : n.title}</p>
              <p className="text-xs muted">{fmtDate(n.created_at)}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
