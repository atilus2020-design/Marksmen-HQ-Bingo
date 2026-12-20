/**
 * Minimal GitHub REST client for the Agent Console (server-side only).
 * Token: a fine-grained PAT limited to ONE repository with
 *   Contents: Read and write · Metadata: Read-only   (nothing else)
 * stored in GITHUB_TOKEN. Every path is re-checked against the policy here as well.
 */
import { canRead, canWrite, normalizePath, type FileChange } from "./policy";

const API = "https://api.github.com";

function cfg() {
  const token = process.env.GITHUB_TOKEN;
  const repo = process.env.GITHUB_REPO; // "owner/name"
  const branch = process.env.GITHUB_BRANCH || "main";
  if (!token || !repo || !/^[\w.-]+\/[\w.-]+$/.test(repo)) throw new Error("GitHub is not configured (GITHUB_TOKEN, GITHUB_REPO).");
  return { token, repo, branch };
}

async function gh<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { token } = cfg();
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "marksmen-hq-agent-console",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    // Never echo headers (they hold the token). Body is GitHub's error message only.
    throw new Error(`GitHub ${res.status} on ${path.split("?")[0]}: ${text.slice(0, 200)}`);
  }
  return (res.status === 204 ? undefined : await res.json()) as T;
}

export interface RepoFile {
  path: string;
  content: string;
  sha: string;
}

export async function readFile(path: string): Promise<RepoFile | null> {
  const p = normalizePath(path);
  if (!p || !canRead(p)) throw new Error(`Reading ${path} is not allowed.`);
  const { repo, branch } = cfg();
  try {
    const data = await gh<{ content: string; encoding: string; sha: string; type: string; size: number }>(
      `/repos/${repo}/contents/${p.split("/").map(encodeURIComponent).join("/")}?ref=${encodeURIComponent(branch)}`,
    );
    if (data.type !== "file") return null;
    if (data.size > 400_000) throw new Error(`${p} is too large to read.`);
    return { path: p, content: Buffer.from(data.content, "base64").toString("utf8"), sha: data.sha };
  } catch (e) {
    if (e instanceof Error && e.message.startsWith("GitHub 404")) return null;
    throw e;
  }
}

/** List repository file paths (optionally under a prefix), honouring the read policy. */
export async function listFiles(prefix = ""): Promise<string[]> {
  const { repo, branch } = cfg();
  const tree = await gh<{ tree: { path: string; type: string }[]; truncated: boolean }>(`/repos/${repo}/git/trees/${encodeURIComponent(branch)}?recursive=1`);
  const pre = prefix.replace(/^\.?\/*/, "");
  return tree.tree.filter((t) => t.type === "blob" && t.path.startsWith(pre) && canRead(t.path)).map((t) => t.path).slice(0, 2000);
}

/** Current blob SHAs for paths (null = file absent). Used to detect conflicts before committing. */
export async function currentShas(paths: string[]): Promise<Record<string, string | null>> {
  const out: Record<string, string | null> = {};
  for (const p of paths) out[p] = (await readFile(p))?.sha ?? null;
  return out;
}

/**
 * Commit several file changes as ONE atomic commit on the configured branch
 * (Git Data API: tree → commit → fast-forward ref). Fails instead of force-pushing.
 */
export async function commitFiles(files: FileChange[], message: string): Promise<{ sha: string; url: string }> {
  const { repo, branch } = cfg();
  for (const f of files) if (!canWrite(f.path)) throw new Error(`Refusing to write ${f.path}`);
  const ref = await gh<{ object: { sha: string } }>(`/repos/${repo}/git/ref/heads/${encodeURIComponent(branch)}`);
  const parent = await gh<{ tree: { sha: string } }>(`/repos/${repo}/git/commits/${ref.object.sha}`);
  const tree = await gh<{ sha: string }>(`/repos/${repo}/git/trees`, {
    method: "POST",
    body: JSON.stringify({
      base_tree: parent.tree.sha,
      tree: files.map((f) =>
        f.content === null
          ? { path: normalizePath(f.path), mode: "100644", type: "blob", sha: null }
          : { path: normalizePath(f.path), mode: "100644", type: "blob", content: f.content },
      ),
    }),
  });
  const commit = await gh<{ sha: string; html_url: string }>(`/repos/${repo}/git/commits`, {
    method: "POST",
    body: JSON.stringify({ message, tree: tree.sha, parents: [ref.object.sha] }),
  });
  await gh(`/repos/${repo}/git/refs/heads/${encodeURIComponent(branch)}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
  return { sha: commit.sha, url: commit.html_url };
}
