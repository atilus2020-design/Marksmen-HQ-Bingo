import agents from "../../generated/agents.json";

export interface AgentDef {
  slug: string;
  name: string;
  description: string;
  model: string;
  apiModel: string;
  personality: string;
  prompt: string;
}

export const AGENTS = agents as AgentDef[];
export const findAgent = (slug: string) => AGENTS.find((a) => a.slug === slug);
/** Browser-safe view (no system prompt). */
export const publicAgents = () => AGENTS.map(({ prompt: _p, ...rest }) => rest);
