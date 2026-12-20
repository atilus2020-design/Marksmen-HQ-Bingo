import { describe, expect, it } from "vitest";
import { hunks, lineDiff } from "@/lib/agents/diff";

describe("line diff", () => {
  it("marks additions and removals", () => {
    const d = lineDiff("a\nb\nc", "a\nB\nc\nd");
    expect(d.map((l) => l.op + l.text)).toEqual([" a", "-b", "+B", " c", "+d"]);
  });
  it("handles new and deleted files", () => {
    expect(lineDiff("", "x\ny").every((l) => l.op === "+")).toBe(true);
    expect(lineDiff("x", "").every((l) => l.op === "-")).toBe(true);
  });
  it("collapses unchanged context", () => {
    const before = Array.from({ length: 30 }, (_, i) => `l${i}`).join("\n");
    const after = before.replace("l15", "L15");
    const h = hunks(lineDiff(before, after), 2);
    expect(h[0]).toEqual({ op: "…", text: "13 unchanged lines" });
    expect(h.filter((l) => l.op === "+" || l.op === "-")).toHaveLength(2);
  });
});
