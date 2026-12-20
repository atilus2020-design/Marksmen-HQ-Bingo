import { describe, expect, it } from "vitest";
import {
  buildGrid,
  canSubmit,
  computedGroupBadges,
  computedIndividualBadges,
  currentPeriod,
  deriveStatus,
  detectBingoLines,
  elapsedPeriods,
  goalProgress,
  groupHealth,
  groupPoints,
  markedMatrix,
  newLines,
  participation,
  recurringPace,
  summarizeBoard,
} from "@/lib/bingo/calc";
import type { GoalInput, YearSettings } from "@/lib/bingo/types";
import { DEFAULT_FREE_CELLS } from "@/lib/bingo/types";

const S: YearSettings = { year: 2027, weeklyTarget: 48, monthlyTarget: 10, onTrackPct: 70, attentionPct: 40 };

let n = 0;
function goal(p: Partial<GoalInput>): GoalInput {
  n++;
  return { id: `g${n}`, row: 1, col: 1, kind: "checklist", status: "active", milestonesDone: 0, milestonesTotal: 3, ...p };
}

/** 22 goals in every non-free cell; `approved` is a list of [row,col]. */
function board(approved: Array<[number, number]> = [], extra: Partial<GoalInput> = {}): GoalInput[] {
  const goals: GoalInput[] = [];
  for (let r = 1; r <= 5; r++)
    for (let c = 1; c <= 5; c++) {
      if (DEFAULT_FREE_CELLS.some(([fr, fc]) => fr === r && fc === c)) continue;
      const isApproved = approved.some(([ar, ac]) => ar === r && ac === c);
      goals.push(goal({ row: r, col: c, status: isApproved ? "approved" : "active", ...extra }));
    }
  return goals;
}

describe("elapsedPeriods (pace math, year boundaries, as-of override)", () => {
  it("is 0 before and on Jan 1, and before the board year", () => {
    expect(elapsedPeriods("weekly", 2027, "2026-12-31")).toBe(0);
    expect(elapsedPeriods("weekly", 2027, "2027-01-01")).toBe(0);
    expect(elapsedPeriods("monthly", 2027, "2027-01-31")).toBe(0);
  });
  it("counts completed weeks", () => {
    expect(elapsedPeriods("weekly", 2027, "2027-01-07")).toBe(0);
    expect(elapsedPeriods("weekly", 2027, "2027-01-08")).toBe(1);
    expect(elapsedPeriods("weekly", 2027, "2027-07-02")).toBe(26); // day 182
    expect(elapsedPeriods("weekly", 2027, "2027-12-31")).toBe(52);
  });
  it("counts completed months", () => {
    expect(elapsedPeriods("monthly", 2027, "2027-02-01")).toBe(1);
    expect(elapsedPeriods("monthly", 2027, "2027-12-31")).toBe(11);
  });
  it("is the full year after the board year ends (historical years)", () => {
    expect(elapsedPeriods("weekly", 2027, "2028-01-01")).toBe(52);
    expect(elapsedPeriods("monthly", 2027, "2030-06-01")).toBe(12);
  });
  it("handles a leap year", () => {
    expect(elapsedPeriods("weekly", 2028, "2028-12-31")).toBe(52); // 365 days → 52 weeks, clamped
    expect(elapsedPeriods("monthly", 2028, "2028-03-01")).toBe(2);
  });
  it("accepts a Date (as-of override passed as Date)", () => {
    expect(elapsedPeriods("monthly", 2027, new Date(Date.UTC(2027, 5, 15)))).toBe(5);
  });
  it("currentPeriod is 1-based and clamped", () => {
    expect(currentPeriod("weekly", 2027, "2027-01-01")).toBe(1);
    expect(currentPeriod("weekly", 2027, "2028-03-01")).toBe(52);
  });
});

describe("recurringPace", () => {
  it("weekly 48/52: expected and on-pace use floor(expected)", () => {
    // 26 weeks elapsed → expected = 48*26/52 = 24
    const p = recurringPace("weekly", range(1, 24), S, "2027-07-02");
    expect(p.elapsed).toBe(26);
    expect(p.expected).toBe(24);
    expect(p.onPace).toBe(true);
    const behind = recurringPace("weekly", range(1, 23), S, "2027-07-02");
    expect(behind.onPace).toBe(false);
  });
  it("monthly 10/12: floor(expected) tolerance", () => {
    // 5 months elapsed → expected = 10*5/12 = 4.17 → floor 4
    expect(recurringPace("monthly", [1, 2, 3, 4], S, "2027-06-10").onPace).toBe(true);
    expect(recurringPace("monthly", [1, 2, 3], S, "2027-06-10").onPace).toBe(false);
  });
  it("one logged week never completes the square", () => {
    const g = goal({ kind: "weekly", loggedPeriods: [1] });
    const p = recurringPace("weekly", [1], S, "2027-01-08");
    expect(p.targetMet).toBe(false);
    expect(canSubmit(g, S, "2027-01-08")).toBe(false);
    expect(deriveStatus(g, S, "2027-01-08")).toBe("in_progress");
  });
  it("ignores duplicate and out-of-range periods", () => {
    expect(recurringPace("monthly", [1, 1, 2, 13, 0, -1], S, "2027-12-31").done).toBe(2);
  });
  it("flags an unreachable target", () => {
    // 20 weeks elapsed, 10 done: 10 + 32 = 42 < 48
    expect(recurringPace("weekly", range(1, 10), S, "2027-05-21").unreachable).toBe(true);
    expect(recurringPace("weekly", range(1, 16), S, "2027-05-21").unreachable).toBe(false);
  });
  it("targetMet once done ≥ threshold (48 weeks, 10 months)", () => {
    expect(recurringPace("weekly", range(1, 48), S, "2027-12-31").targetMet).toBe(true);
    expect(recurringPace("monthly", range(1, 10), S, "2027-12-31").targetMet).toBe(true);
    expect(recurringPace("monthly", range(1, 9), S, "2027-12-31").targetMet).toBe(false);
  });
  it("respects per-year configurable thresholds", () => {
    const p = recurringPace("weekly", range(1, 40), { ...S, weeklyTarget: 40 }, "2027-12-31");
    expect(p.threshold).toBe(40);
    expect(p.targetMet).toBe(true);
  });
});

describe("deriveStatus", () => {
  it("free space when no goal", () => expect(deriveStatus(undefined, S, "2027-05-01")).toBe("free"));
  it("approved → completed; submitted → submitted (even if overdue)", () => {
    expect(deriveStatus(goal({ status: "approved", deadline: "2027-03-31" }), S, "2027-06-01")).toBe("completed");
    expect(deriveStatus(goal({ status: "submitted", deadline: "2027-03-31" }), S, "2027-06-01")).toBe("submitted");
  });
  it("one-time goal past deadline and not approved → behind", () => {
    expect(deriveStatus(goal({ deadline: "2027-03-31", milestonesDone: 2 }), S, "2027-04-01")).toBe("behind");
  });
  it("one-time on the deadline day is not yet behind", () => {
    expect(deriveStatus(goal({ deadline: "2027-03-31" }), S, "2027-03-31")).toBe("upcoming");
  });
  it("one-time with progress → in progress, without → upcoming", () => {
    expect(deriveStatus(goal({ deadline: "2027-12-31", milestonesDone: 1 }), S, "2027-04-01")).toBe("in_progress");
    expect(deriveStatus(goal({ deadline: "2027-12-31" }), S, "2027-04-01")).toBe("upcoming");
    expect(deriveStatus(goal({ kind: "counter", target: 500, counterValue: 40 }), S, "2027-04-01")).toBe("in_progress");
  });
  it("returned goals are derived like active ones", () => {
    expect(deriveStatus(goal({ status: "returned", deadline: "2027-12-31", milestonesDone: 3 }), S, "2027-04-01")).toBe(
      "in_progress",
    );
  });
  it("recurring: nothing elapsed → upcoming, below pace → behind, else yellow/blue", () => {
    expect(deriveStatus(goal({ kind: "weekly", loggedPeriods: [] }), S, "2027-01-05")).toBe("upcoming");
    expect(deriveStatus(goal({ kind: "weekly", loggedPeriods: [] }), S, "2027-03-01")).toBe("behind");
    // 1 week elapsed: expected 0.92 → floor 0 → on pace with nothing logged → blue
    expect(deriveStatus(goal({ kind: "weekly", loggedPeriods: [] }), S, "2027-01-08")).toBe("upcoming");
    expect(deriveStatus(goal({ kind: "monthly", loggedPeriods: [1, 2] }), S, "2027-03-05")).toBe("in_progress");
  });
});

describe("bingo line detection", () => {
  it("detects nothing on an empty board (free spaces alone are not a line)", () => {
    expect(summarizeBoard(board()).bingos).toHaveLength(0);
  });
  it("completes row 5 using its two free spaces", () => {
    const s = summarizeBoard(board([[5, 1], [5, 2], [5, 4]]));
    expect(s.bingos.map((l) => `${l.kind}${l.index}`)).toEqual(["row5"]);
  });
  it("completes column 5 using its two free spaces", () => {
    const s = summarizeBoard(board([[1, 5], [2, 5], [4, 5]]));
    expect(s.bingos.map((l) => `${l.kind}${l.index}`)).toEqual(["col5"]);
  });
  it("detects every row and column", () => {
    for (let r = 1; r <= 5; r++) {
      const cells: Array<[number, number]> = [1, 2, 3, 4, 5].map((c) => [r, c]);
      expect(summarizeBoard(board(cells)).bingos.some((l) => l.kind === "row" && l.index === r)).toBe(true);
      const colCells: Array<[number, number]> = [1, 2, 3, 4, 5].map((x) => [x, r]);
      expect(summarizeBoard(board(colCells)).bingos.some((l) => l.kind === "col" && l.index === r)).toBe(true);
    }
  });
  it("detects both diagonals (main uses free 5,5)", () => {
    const main = summarizeBoard(board([[1, 1], [2, 2], [3, 3], [4, 4]]));
    expect(main.bingos.map((l) => `${l.kind}${l.index}`)).toEqual(["diag1"]);
    const anti = summarizeBoard(board([[1, 5], [2, 4], [3, 3], [4, 2], [5, 1]]));
    expect(anti.bingos.map((l) => `${l.kind}${l.index}`)).toEqual(["diag2"]);
  });
  it("a full board has all 12 lines and is a blackout", () => {
    const all: Array<[number, number]> = [];
    for (let r = 1; r <= 5; r++) for (let c = 1; c <= 5; c++) all.push([r, c]);
    const s = summarizeBoard(board(all));
    expect(s.bingos).toHaveLength(12);
    expect(s.blackout).toBe(true);
    expect(s.approved).toBe(22);
    expect(s.completionPct).toBe(100);
  });
  it("submitted / in-progress squares do not mark", () => {
    const goals = board([[5, 1], [5, 2]]);
    goals.find((g) => g.row === 5 && g.col === 4)!.status = "submitted";
    expect(summarizeBoard(goals).bingos).toHaveLength(0);
  });
  it("works with configurable free cells", () => {
    const free: Array<[number, number]> = [[1, 1], [1, 2], [1, 3]];
    const goals = board().filter((g) => !(g.row === 1 && g.col <= 3));
    const grid = buildGrid(goals, free);
    expect(detectBingoLines(markedMatrix(grid))).toHaveLength(0);
    goals.push(goal({ row: 1, col: 4, status: "approved" }), goal({ row: 1, col: 5, status: "approved" }));
    // (1,4) and (1,5) existed before as non-free goals from board(); replace them
    const g2 = goals.filter((g) => !(g.row === 1 && g.col >= 4 && g.status !== "approved"));
    expect(detectBingoLines(markedMatrix(buildGrid(g2, free))).map((l) => `${l.kind}${l.index}`)).toEqual(["row1"]);
  });
  it("newLines reports only freshly completed lines", () => {
    const before = summarizeBoard(board([[5, 1], [5, 2], [5, 4]])).bingos;
    const after = summarizeBoard(board([[5, 1], [5, 2], [5, 4], [1, 5], [2, 5], [4, 5]])).bingos;
    expect(newLines(before, after).map((l) => `${l.kind}${l.index}`)).toEqual(["col5"]);
  });
});

describe("completion percentages exclude free spaces", () => {
  it("is always out of 22", () => {
    const s = summarizeBoard(board([[1, 1]]));
    expect(s.totalGoals).toBe(22);
    expect(s.approved).toBe(1);
    expect(s.completionPct).toBe(5); // 1/22 = 4.5% → 5
  });
  it("an empty board with 3 free spaces is 0%", () => {
    expect(summarizeBoard(board()).completionPct).toBe(0);
  });
});

describe("goalProgress / canSubmit", () => {
  it("checklist progress and submit gate", () => {
    const g = goal({ milestonesDone: 2, milestonesTotal: 3 });
    expect(goalProgress(g, S, "2027-02-01").label).toBe("2 of 3");
    expect(canSubmit(g, S, "2027-02-01")).toBe(false);
    expect(canSubmit({ ...g, milestonesDone: 3 }, S, "2027-02-01")).toBe(true);
    expect(canSubmit({ ...g, milestonesDone: 3, status: "submitted" }, S, "2027-02-01")).toBe(false);
  });
  it("counter progress", () => {
    const g = goal({ kind: "counter", target: 1500, counterValue: 1500 });
    expect(goalProgress(g, S, "2027-02-01", "dollars").label).toBe("1,500 of 1,500 dollars");
    expect(canSubmit(g, S, "2027-02-01")).toBe(true);
  });
});

describe("groupHealth (goals currently due)", () => {
  it("is Not started when nothing is due", () => {
    const h = groupHealth([goal({ deadline: "2027-12-31" })], S, "2027-01-03");
    expect(h.label).toBe("not_started");
    expect(h.score).toBeNull();
  });
  it("counts passed deadlines and elapsed recurring goals", () => {
    const goals = [
      goal({ deadline: "2027-03-31", status: "approved" }), // due, met
      goal({ deadline: "2027-03-31" }), // due, not met
      goal({ deadline: "2027-12-31" }), // not due
      goal({ kind: "monthly", loggedPeriods: [1, 2, 3] }), // 4 elapsed: expected 3.33→3, on pace: met
    ];
    const h = groupHealth(goals, S, "2027-05-02");
    expect(h.due).toBe(3);
    expect(h.met).toBe(2);
    expect(h.pct).toBe(67);
    expect(h.label).toBe("needs_attention");
  });
  it("labels on track ≥ 70%, behind < 40%, with configurable thresholds", () => {
    const goals = [goal({ deadline: "2027-03-31", status: "approved" }), goal({ deadline: "2027-03-31" })];
    expect(groupHealth(goals, S, "2027-04-02").label).toBe("needs_attention"); // 50%
    expect(groupHealth(goals, { ...S, onTrackPct: 50 }, "2027-04-02").label).toBe("on_track");
    expect(groupHealth([goal({ deadline: "2027-03-31" })], S, "2027-04-02").label).toBe("behind");
  });
  it("is not based on share of annual goals done", () => {
    // Nothing approved yet but everything due is on pace → on track
    const goals = [goal({ kind: "weekly", loggedPeriods: [1, 2, 3] }), goal({ deadline: "2027-12-31" })];
    expect(groupHealth(goals, S, "2027-01-25").label).toBe("on_track");
  });
});

describe("points, participation, badges", () => {
  it("points: 10/approved, 25/bingo, 1/recurring log", () => {
    expect(groupPoints({ approvedGoals: 3, bingos: 1, recurringLogs: 7 })).toBe(62);
    expect(groupPoints({ approvedGoals: 1, bingos: 1, recurringLogs: 1 }, { perApprovedGoal: 5, perBingo: 50, perRecurringLog: 2 })).toBe(57);
  });
  it("participation counts members active in the trailing 30 days", () => {
    const p = participation(
      ["a", "b", "c", "d"],
      [
        { profileId: "a", at: "2027-03-30T12:00:00Z" },
        { profileId: "a", at: "2027-03-05T12:00:00Z" },
        { profileId: "b", at: "2027-01-01T12:00:00Z" }, // outside window
        { profileId: "z", at: "2027-03-30T12:00:00Z" }, // not a member
      ],
      "2027-03-31",
    );
    expect(p.activeMembers).toBe(1);
    expect(p.byProfile.a).toBe(2);
    expect(p.pct).toBe(25);
  });
  it("participation with no members is 0%", () => {
    expect(participation([], [], "2027-03-31").pct).toBe(0);
  });
  it("group badges", () => {
    const all: Array<[number, number]> = [];
    for (let r = 1; r <= 5; r++) for (let c = 1; c <= 5; c++) all.push([r, c]);
    const goals = board(all, { category: "Impact" });
    const b = computedGroupBadges(goals, S, "2027-06-01", { helpedApprovedEvent: true });
    expect(b).toEqual(expect.arrayContaining(["first_strike", "blackout_champion", "kingdom_impact", "iron_sharpens_iron"]));
    expect(computedGroupBadges(board(), S, "2027-06-01")).toEqual([]);
  });
  it("consistency champion requires all recurring squares on pace", () => {
    const onPace = [goal({ kind: "monthly", loggedPeriods: [1, 2] }), goal({ kind: "weekly", loggedPeriods: range(1, 8) })];
    expect(computedGroupBadges(onPace, S, "2027-03-05")).toContain("consistency_champion");
    const off = [...onPace, goal({ kind: "weekly", loggedPeriods: [] })];
    expect(computedGroupBadges(off, S, "2027-03-05")).not.toContain("consistency_champion");
  });
  it("individual badges", () => {
    expect(computedIndividualBadges({ contributions: 15, volunteered: 1, leadsGroup: true })).toEqual([
      "first_step",
      "stepped_up",
      "faithful_servant",
      "shepherd",
    ]);
    expect(computedIndividualBadges({ contributions: 0, volunteered: 0, leadsGroup: false })).toEqual([]);
  });
});

function range(a: number, b: number): number[] {
  return Array.from({ length: b - a + 1 }, (_, i) => a + i);
}
