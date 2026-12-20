import { describe, expect, it } from "vitest";
import { canRead, canWrite, looksLikeSecret, normalizePath, resolveModel, validateProposal } from "@/lib/agents/policy";

describe("agent path policy", () => {
  it("allows app source, docs, tests and migrations", () => {
    for (const p of ["src/app/(app)/boards/page.tsx", "src/components/BingoBoard.tsx", "src/lib/bingo/calc.ts", "docs/testing.md", "tests/unit/calc.test.ts", "supabase/migrations/20270101000000_add_streaks.sql", "README.md", "public/icons/icon.svg"])
      expect(canWrite(p), p).toBe(true);
  });
  it("denies secrets, infra, CI, agent config, dependencies and the policy itself", () => {
    for (const p of [".env", ".env.local", "src/.env", "netlify.toml", "netlify/functions/agent-approve.mts", ".github/workflows/ci.yml", ".claude/agents/builder.md", "package.json", "package-lock.json", "scripts/build-agents.mjs", "src/lib/agents/policy.ts", "src/middleware.ts", "src/lib/supabase/server.ts", "next.config.mjs", "supabase/seed.sql", "supabase/config.jsonc", "src/lib/secrets.ts", "public/server.key"])
      expect(canWrite(p), p).toBe(false);
  });
  it("denies anything not explicitly allowed", () => {
    expect(canWrite("random.txt")).toBe(false);
    expect(canWrite("src/app/page.js")).toBe(false);
    expect(canWrite("supabase/migrations/bad name.sql")).toBe(false);
  });
  it("rejects traversal and absolute paths", () => {
    for (const p of ["../etc/passwd", "src/../.env", "/src/app/x.ts", "C:/x.ts", "src//app/x.ts", "src/./app.ts", ""]) {
      expect(normalizePath(p), p).toBeNull();
      expect(canWrite(p), p).toBe(false);
    }
    expect(normalizePath("./src\\app\\x.ts")).toBe("src/app/x.ts");
  });
  it("reads anything except secrets and vendor dirs", () => {
    expect(canRead("src/lib/agents/policy.ts")).toBe(true);
    expect(canRead("netlify.toml")).toBe(true);
    expect(canRead(".env.local")).toBe(false);
    expect(canRead("node_modules/x/index.js")).toBe(false);
  });
  it("validates whole proposals", () => {
    expect(validateProposal([{ path: "docs/a.md", content: "# hi" }])).toEqual([]);
    expect(validateProposal([])).toHaveLength(1);
    const errs = validateProposal([{ path: "docs/a.md", content: "x" }, { path: "docs/a.md", content: "y" }, { path: "netlify.toml", content: "" }]);
    expect(errs.join(" ")).toMatch(/Duplicate/);
    expect(errs.join(" ")).toMatch(/allow-list: netlify.toml/);
    expect(validateProposal(Array.from({ length: 13 }, (_, i) => ({ path: `docs/f${i}.md`, content: "x" }))).join(" ")).toMatch(/Too many/);
    expect(validateProposal([{ path: "docs/big.md", content: "x".repeat(200_001) }]).join(" ")).toMatch(/larger/);
    expect(validateProposal([{ path: "src/lib/k.ts", content: 'const k = "sk-ant-api03-abcdefghijklmnopqrstuvwxyz";' }]).join(" ")).toMatch(/secret/);
  });
  it("detects secret-shaped strings", () => {
    expect(looksLikeSecret("github_pat_11ABCDEFG0123456789_abcdefghijklmnop")).toBe(true);
    expect(looksLikeSecret("-----BEGIN RSA PRIVATE KEY-----")).toBe(true);
    expect(looksLikeSecret("const color = '#123C59';")).toBe(false);
  });
  it("maps agent model names to API model ids", () => {
    expect(resolveModel("opus")).toBe("claude-opus-5-5");
    expect(resolveModel("sonnet")).toBe("claude-sonnet-5-5");
    expect(resolveModel("haiku")).toBe("claude-haiku-5-5");
    expect(resolveModel("inherit")).toBe("claude-opus-5-5");
    expect(resolveModel(undefined)).toBe("claude-opus-5-5");
    expect(resolveModel("claude-sonnet-5-5")).toBe("claude-sonnet-5-5");
    expect(resolveModel("gpt-4; rm -rf")).toBe("claude-opus-5-5");
  });
});
