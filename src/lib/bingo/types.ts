/**
 * Shared domain types for Marksmen HQ bingo boards.
 * Derived values (status, pace, lines, health, points) are always computed
 * from these inputs by pure functions in this folder — never stored.
 */

export type Timeline = "annual" | "midyear" | "q1" | "weekly" | "monthly";
export type GoalKind = "checklist" | "counter" | "weekly" | "monthly";
export type WorkflowStatus = "active" | "submitted" | "approved" | "returned";

/** Visual status of a square (section 3 of the spec). */
export type SquareStatus =
  | "free" // gray
  | "upcoming" // blue
  | "in_progress" // yellow
  | "submitted" // purple
  | "completed" // green
  | "behind"; // red

export interface YearSettings {
  year: number;
  weeklyTarget: number; // default 48 of 52
  monthlyTarget: number; // default 10 of 12
  onTrackPct: number; // default 70
  attentionPct: number; // default 40
}

export const DEFAULT_YEAR_SETTINGS: Omit<YearSettings, "year"> = {
  weeklyTarget: 48,
  monthlyTarget: 10,
  onTrackPct: 70,
  attentionPct: 40,
};

/** Minimal goal shape needed by the calculators. */
export interface GoalInput {
  id: string;
  row: number; // 1..5
  col: number; // 1..5
  kind: GoalKind;
  status: WorkflowStatus;
  /** ISO date (YYYY-MM-DD) for one-time goals. */
  deadline?: string | null;
  /** Numeric target for counters. Ignored otherwise. */
  target?: number | null;
  counterValue?: number | null;
  milestonesDone?: number;
  milestonesTotal?: number;
  /** Distinct periods logged (week 1..52 or month 1..12). */
  loggedPeriods?: number[];
  category?: string;
}

export interface Cell {
  row: number;
  col: number;
  free: boolean;
  goal?: GoalInput;
}

export interface PointsConfig {
  perApprovedGoal: number;
  perBingo: number;
  perRecurringLog: number;
}

export const DEFAULT_POINTS: PointsConfig = {
  perApprovedGoal: 10,
  perBingo: 25,
  perRecurringLog: 1,
};

export const DEFAULT_FREE_CELLS: Array<[number, number]> = [
  [3, 5],
  [5, 3],
  [5, 5],
];

export const TIMELINES: { key: Timeline; label: string; short: string; hint: string }[] = [
  { key: "annual", label: "Annual", short: "Annual", hint: "6–12 months, due Dec 31" },
  { key: "midyear", label: "Midyear", short: "Midyear", hint: "3–6 months, due Jun 30" },
  { key: "q1", label: "First Quarter", short: "Q1", hint: "3 months, due Mar 31" },
  { key: "weekly", label: "Weekly", short: "Weekly", hint: "Recurring every week" },
  { key: "monthly", label: "Monthly", short: "Monthly", hint: "Recurring every month" },
];

export const STATUS_META: Record<SquareStatus, { label: string; color: string }> = {
  free: { label: "Free space", color: "gray" },
  upcoming: { label: "Upcoming", color: "blue" },
  in_progress: { label: "In progress", color: "yellow" },
  submitted: { label: "Submitted for review", color: "purple" },
  completed: { label: "Completed", color: "green" },
  behind: { label: "Behind schedule", color: "red" },
};
