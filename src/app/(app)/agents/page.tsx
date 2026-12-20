import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageHeader } from "@/components/ui";
import { AgentConsole } from "@/components/AgentConsole";
import { requireViewer } from "@/lib/data";
import { publicAgents } from "@/lib/agents/registry";

export const metadata: Metadata = { title: "Agent Console" };

export default async function AgentsPage() {
  const viewer = await requireViewer();
  if (!viewer.isAdmin && !viewer.isTech) redirect("/?denied=agents");
  const agents = publicAgents();
  return (
    <div className="space-y-4">
      <PageHeader
        title="Agent Console"
        subtitle="Chat with the project's AI agents. They can read the code and propose changes. Nothing is committed until you click Approve."
      />
      <AgentConsole agents={agents} />
    </div>
  );
}
