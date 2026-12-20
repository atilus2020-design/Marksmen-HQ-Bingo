import { describe, expect, it } from "vitest";
import { parseGoalRows } from "@/lib/import";

const header = ["Group", "Row", "Col", "Category", "Timeline", "Title", "Kind", "Target", "Unit", "Deadline", "Milestones", "Sensitive"];

describe("goal import parser", () => {
  it("parses checklist, counter and recurring rows with defaults", () => {
    const { goals, errors } = parseGoalRows(
      [
        header,
        ["Media", 1, 2, "Content Creation", "Annual", "3 Chase Hayes commercials", "checklist", "", "", "", "Commercial 1; Commercial 2; Commercial 3", ""],
        ["Food", 1, 4, "Impact", "", "Serve 500 plates", "counter", "500", "plates", "", "", ""],
        ["Media", 4, 1, "Meetings", "", "Weekly team huddle", "", "", "", "", "", ""],
        ["Media", 3, 1, "Meetings", "Q1", "Create team workflow", "", "", "", "", "", "yes"],
      ],
      2027,
    );
    expect(errors).toEqual([]);
    expect(goals[0].milestones).toEqual(["Commercial 1", "Commercial 2", "Commercial 3"]);
    expect(goals[0].deadline).toBe("2027-12-31");
    expect(goals[1]).toMatchObject({ kind: "counter", target: 500, unit: "plates" });
    expect(goals[2]).toMatchObject({ kind: "weekly", timeline: "weekly", deadline: null, milestones: [] });
    expect(goals[3]).toMatchObject({ timeline: "q1", deadline: "2027-03-31", sensitive: true });
    expect(goals[3].milestones).toEqual(["Plan approved", "Work completed", "Evidence uploaded"]);
  });

  it("accepts Excel serial and US dates", () => {
    const { goals } = parseGoalRows(
      [header, ["Media", 2, 1, "", "", "A", "", "", "", 46568, "", ""], ["Media", 2, 2, "", "", "B", "", "", "", "6/15/2027", "", ""]],
      2027,
    );
    expect(goals[0].deadline).toBe("2027-06-30");
    expect(goals[1].deadline).toBe("2027-06-15");
  });

  it("reports missing columns, bad cells, duplicates and counters without targets", () => {
    expect(parseGoalRows([["Title"]], 2027).errors[0]).toMatch(/Missing column/);
    const { errors, goals } = parseGoalRows(
      [
        header,
        ["Media", 9, 1, "", "", "Bad row", "", "", "", "", "", ""],
        ["Media", 1, 1, "", "", "A", "", "", "", "", "", ""],
        ["Media", 1, 1, "", "", "Dup", "", "", "", "", "", ""],
        ["Media", 1, 3, "", "", "Counter", "counter", "", "", "", "", ""],
        ["", "", "", "", "", "", "", "", "", "", "", ""],
      ],
      2027,
    );
    expect(goals).toHaveLength(1);
    expect(errors).toHaveLength(3);
  });
});
