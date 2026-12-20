// Build step (runs before `next dev` / `next build`):
// 1. Reads .claude/agents/*.md (YAML frontmatter + Markdown system prompt) and writes
//    src/generated/agents.json, which the Agent Console page and Netlify Functions import.
// 2. Copies the one-page guides from docs/ to public/guides/ so the Resource Center can link them.
import { mkdirSync, readdirSync, readFileSync, writeFileSync, copyFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import matter from "gray-matter";

const root = process.cwd();
const dir = join(root, ".claude", "agents");
const MODEL = { opus: "claude-opus-5-5", sonnet: "claude-sonnet-5-5", haiku: "claude-haiku-5-5" };

const agents = [];
if (existsSync(dir)) {
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
    const { data, content } = matter(readFileSync(join(dir, file), "utf8"));
    const slug = file.replace(/\.md$/, "");
    if (!/^[a-z0-9-]+$/.test(slug)) {
      console.warn(`[agents] skipping ${file}: file names must be lowercase letters, digits and dashes`);
      continue;
    }
    const model = String(data.model ?? "inherit").toLowerCase();
    agents.push({
      slug,
      name: String(data.name ?? slug),
      description: String(data.description ?? ""),
      model,
      apiModel: MODEL[model] ?? (/^claude-[a-z0-9-]+$/.test(model) ? model : "claude-opus-5-5"),
      personality: String(data.personality ?? data.description ?? ""),
      prompt: content.trim(),
    });
  }
}
mkdirSync(join(root, "src", "generated"), { recursive: true });
writeFileSync(join(root, "src", "generated", "agents.json"), JSON.stringify(agents, null, 2));
console.log(`[agents] ${agents.length} agent(s) → src/generated/agents.json`);

mkdirSync(join(root, "public", "guides"), { recursive: true });
for (const g of ["admin-guide.md", "leader-guide.md"]) {
  const src = join(root, "docs", g);
  if (existsSync(src)) copyFileSync(src, join(root, "public", "guides", g));
}
