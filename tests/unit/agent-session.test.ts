import { beforeAll, describe, expect, it } from "vitest";
import { internalSignature, issueToken, passwordMatches, readCookie, sameOrigin, verifyInternal, verifyToken } from "@/lib/agents/session";

beforeAll(() => {
  process.env.AGENT_CONSOLE_SESSION_SECRET = "test-secret-test-secret-test-secret-123";
  process.env.AGENT_CONSOLE_PASSWORD = "correct horse battery";
});

describe("agent console session", () => {
  it("checks the password", () => {
    expect(passwordMatches("correct horse battery")).toBe(true);
    expect(passwordMatches("wrong")).toBe(false);
    expect(passwordMatches("")).toBe(false);
  });
  it("refuses to work with a weak configured password", () => {
    const keep = process.env.AGENT_CONSOLE_PASSWORD;
    process.env.AGENT_CONSOLE_PASSWORD = "short";
    expect(passwordMatches("short")).toBe(false);
    process.env.AGENT_CONSOLE_PASSWORD = keep;
  });
  it("issues tokens that verify, expire and resist tampering", () => {
    const now = Date.now();
    const t = issueToken(now);
    expect(verifyToken(t, now)).toBe(true);
    expect(verifyToken(t, now + 9 * 3600 * 1000)).toBe(false);
    const [exp, n, mac] = t.split(".");
    expect(verifyToken(`${Number(exp) + 99999}.${n}.${mac}`, now)).toBe(false);
    expect(verifyToken("garbage", now)).toBe(false);
    expect(verifyToken(null, now)).toBe(false);
  });
  it("reads cookies and checks same-origin", () => {
    const req = new Request("https://hq.example.org/api/agent/chat", { method: "POST", headers: { cookie: "a=1; mhq_agent=abc.def.ghi", origin: "https://hq.example.org", "x-agent-console": "1" } });
    expect(readCookie(req)).toBe("abc.def.ghi");
    expect(sameOrigin(req)).toBe(true);
    expect(sameOrigin(new Request("https://hq.example.org/x", { method: "POST", headers: { origin: "https://evil.example", "x-agent-console": "1" } }))).toBe(false);
    expect(sameOrigin(new Request("https://hq.example.org/x", { method: "POST", headers: { origin: "https://hq.example.org" } }))).toBe(false);
  });
  it("signs internal background calls", () => {
    expect(verifyInternal("job1", internalSignature("job1"))).toBe(true);
    expect(verifyInternal("job2", internalSignature("job1"))).toBe(false);
    expect(verifyInternal("job1", null)).toBe(false);
  });
});
