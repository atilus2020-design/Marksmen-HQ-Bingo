/**
 * Agent Console policy: which repository paths an agent may READ and which it may CHANGE.
 * Pure and unit tested (tests/unit/agent-policy.test.ts). Used by the Netlify Functions
 * both when an agent proposes a change and again, server-side, when a human approves it.
 *
 * Rule order: deny wins over allow. Anything not explicitly allowed is denied.
 */

/** Paths agents may propose changes to. */
export const WRITE_ALLOW: RegExp[] = [
  /^src\/(app|components|lib)\/.+\.(ts|tsx|css)$/,
  /^docs\/.+\.md$/,
  /^tests\/(unit|e2e|db)\/.+\.ts$/,
  /^public\/.+\.(svg|png|webmanifest|md|txt)$/,
  /^supabase\/migrations\/\d{14}_[a-z0-9_]+\.sql$/,
  /^README\.md$/,
];

/** Never writable, even if an allow rule matches. */
export const WRITE_DENY: RegExp[] = [
  /(^|\/)\.env/i, // .env, .env.local …
  /^netlify\.toml$/,
  /^netlify\//, // the functions that hold the keys and enforce this policy
  /^\.github\//,
  /^\.claude\//, // agents may not rewrite their own instructions
  /^scripts\//,
  /^src\/lib\/agents\//, // this policy, the GitHub client and the runner
  /^src\/middleware\.ts$/,
  /^src\/lib\/supabase\//,
  /(^|\/)(package(-lock)?\.json|pnpm-lock\.yaml|yarn\.lock)$/,
  /^next\.config\./,
  /^supabase\/(config|seed)/,
  /(secret|credential|private[-_]?key)/i,
  /\.(pem|key|p12|pfx)$/i,
];

/** Paths agents may read (for context). Secrets never; everything else in the repo is fine. */
export const READ_DENY: RegExp[] = [/(^|\/)\.env/i, /\.(pem|key|p12|pfx)$/i, /(^|\/)node_modules\//, /^\.git\//];

export const MAX_FILE_BYTES = 200_000;
export const MAX_FILES_PER_PROPOSAL = 12;

/** Normalise and reject traversal / absolute / odd paths. Returns null when unsafe. */
export function normalizePath(input: string): string | null {
  if (typeof input !== "string") return null;
  const p = input.trim().replace(/\\/g, "/").replace(/^\.\//, "");
  if (!p || p.length > 300) return null;
  if (p.startsWith("/") || /^[a-z]:/i.test(p)) return null;
  if (p.split("/").some((seg) => seg === ".." || seg === "." || seg === "")) return null;
  if (/[\u0000-\u001f<>|"?*]/.test(p)) return null;
  return p;
}

export function canRead(path: string): boolean {
  const p = normalizePath(path);
  return !!p && !READ_DENY.some((r) => r.test(p));
}

export function canWrite(path: string): boolean {
  const p = normalizePath(path);
  if (!p) return false;
  if (WRITE_DENY.some((r) => r.test(p))) return false;
  return WRITE_ALLOW.some((r) => r.test(p));
}

export interface FileChange {
  path: string;
  /** Full new file content. null = delete the file. */
  content: string | null;
}

/** Validate a whole proposal. Returns a list of human-readable problems (empty = OK). */
export function validateProposal(files: FileChange[]): string[] {
  const errors: string[] = [];
  if (!Array.isArray(files) || files.length === 0) return ["The proposal has no file changes."];
  if (files.length > MAX_FILES_PER_PROPOSAL) errors.push(`Too many files (${files.length}); the limit is ${MAX_FILES_PER_PROPOSAL}.`);
  const seen = new Set<string>();
  for (const f of files) {
    const p = normalizePath(f.path);
    if (!p) { errors.push(`Unsafe path: ${String(f.path).slice(0, 80)}`); continue; }
    if (seen.has(p)) errors.push(`Duplicate path: ${p}`);
    seen.add(p);
    if (!canWrite(p)) errors.push(`Not on the allow-list: ${p}`);
    if (f.content !== null && typeof f.content !== "string") errors.push(`Bad content for ${p}`);
    if (typeof f.content === "string" && new TextEncoder().encode(f.content).length > MAX_FILE_BYTES) errors.push(`${p} is larger than ${MAX_FILE_BYTES / 1000} KB.`);
    if (typeof f.content === "string" && looksLikeSecret(f.content)) errors.push(`${p} appears to contain a secret or API key.`);
  }
  return errors;
}

/** Cheap secret scan so an agent can't commit a key it saw (it never sees one, but belt and braces). */
export function looksLikeSecret(text: string): boolean {
  return [
    /sk-ant-[a-z0-9-_]{20,}/i,
    /github_pat_[A-Za-z0-9_]{20,}/,
    /gh[pousr]_[A-Za-z0-9]{30,}/,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
    /eyJhbGciOiJIUzI1NiIs[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{40,}/, // JWT-shaped (e.g. service-role key)
    /re_[A-Za-z0-9]{20,}/, // Resend
  ].some((r) => r.test(text));
}

/** Map `.claude/agents` frontmatter `model:` values to Claude API model IDs. */
export function resolveModel(model: string | undefined | null): string {
  const m = (model ?? "").trim().toLowerCase();
  if (!m || m === "inherit" || m === "default" || m === "opus") return "claude-opus-5-5";
  if (m === "sonnet") return "claude-sonnet-5-5";
  if (m === "haiku") return "claude-haiku-5-5";
  if (/^claude-[a-z0-9-]+$/.test(m)) return m;
  return "claude-opus-5-5";
}
