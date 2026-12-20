/**
 * Pure calculation logic for Marksmen HQ. No I/O, no Date.now() — the caller
 * passes `asOf` (today, or the admin as-of override) so everything is testable.
 */
import {
  type Cell,
  type GoalInput,
  type GoalKind,
  type PointsConfig,
  type SquareStatus,
  type YearSettings,
  DEFAULT_POINTS,
  DEFAULT_FREE_CELLS,
} from "./types";

const DAY_MS = 86_400_000;

/** Parse YYYY-MM-DD (or a full ISO string) as a UTC calendar date. */
export function toUtcDate(d: string | Date): Date {
  if (d instanceof Date) return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function isRecurring(kind: GoalKind): kind is "weekly" | "monthly" {
  return kind === "weekly" || kind === "monthly";
}

export function periodsInYear(kind: "weekly" | "monthly"): number {
  return kind === "weekly" ? 52 : 12;
}

/**
 * Completed weeks or months since Jan 1 of `year`, as of `asOf`.
 * Week n is complete once 7·n days have passed since Jan 1.
 * Month n is complete once the calendar month has ended.
 */
export function elapsedPeriods(kind: "weekly" | "monthly", year: number, asOf: string | Date): number {
  const today = toUtcDate(asOf);
  const total = periodsInYear(kind);
  if (today.getUTCFullYear() < year) return 0;
  if (today.getUTCFullYear() > year) return total;
  if (kind === "monthly") return today.getUTCMonth(); // Jan → 0 complete, Dec → 11
  const jan1 = Date.UTC(year, 0, 1);
  const days = Math.floor((today.getTime() - jan1) / DAY_MS);
  return Math.max(0, Math.min(total, Math.floor(days / 7)));
}

/** Current (in-progress) period number for logging UIs: 1-based, clamped. */
export function currentPeriod(kind: "weekly" | "monthly", year: number, asOf: string | Date): number {
  return Math.min(periodsInYear(kind), elapsedPeriods(kind, year, asOf) + 1);
}

export interface Pace {
  done: number;
  elapsed: number;
  total: number;
  threshold: number;
  expected: number;
  onPace: boolean;
  /** The threshold can no longer be reached this year. */
  unreachable: boolean;
  /** done ≥ threshold → may be submitted for approval. */
  targetMet: boolean;
}

export function countDistinctPeriods(periods: number[] | undefined, total: number): number {
  if (!periods) return 0;
  return new Set(periods.filter((p) => Number.isInteger(p) && p >= 1 && p <= total)).size;
}

export function recurringPace(
  kind: "weekly" | "monthly",
  loggedPeriods: number[] | undefined,
  settings: Pick<YearSettings, "year" | "weeklyTarget" | "monthlyTarget">,
  asOf: string | Date,
): Pace {
  const total = periodsInYear(kind);
  const threshold = kind === "weekly" ? settings.weeklyTarget : settings.monthlyTarget;
  const elapsed = elapsedPeriods(kind, settings.year, asOf);
  const done = countDistinctPeriods(loggedPeriods, total);
  const expected = (threshold * elapsed) / total;
  return {
    done,
    elapsed,
    total,
    threshold,
    expected,
    onPace: done >= Math.floor(expected),
    unreachable: done + (total - elapsed) < threshold,
    targetMet: done >= threshold,
  };
}

function hasProgress(goal: GoalInput): boolean {
  if (goal.kind === "checklist") return (goal.milestonesDone ?? 0) > 0;
  if (goal.kind === "counter") return (goal.counterValue ?? 0) > 0;
  return (goal.loggedPeriods?.length ?? 0) > 0;
}

/**
 * THE status derivation (spec §3). One pure function; unit tested.
 */
export function deriveStatus(
  goal: GoalInput | undefined,
  settings: Pick<YearSettings, "year" | "weeklyTarget" | "monthlyTarget">,
  asOf: string | Date,
): SquareStatus {
  if (!goal) return "free";
  if (goal.status === "approved") return "completed";
  if (goal.status === "submitted") return "submitted";

  if (isRecurring(goal.kind)) {
    const p = recurringPace(goal.kind, goal.loggedPeriods, settings, asOf);
    if (p.elapsed === 0) return "upcoming";
    if (!p.onPace) return "behind";
    return p.done > 0 ? "in_progress" : "upcoming";
  }

  if (goal.deadline && toUtcDate(asOf).getTime() > toUtcDate(goal.deadline).getTime()) return "behind";
  return hasProgress(goal) ? "in_progress" : "upcoming";
}

export interface Progress {
  current: number;
  target: number;
  fraction: number; // 0..1
  label: string;
}

export function goalProgress(
  goal: GoalInput,
  settings: Pick<YearSettings, "year" | "weeklyTarget" | "monthlyTarget">,
  asOf: string | Date,
  unit?: string | null,
): Progress {
  let current = 0;
  let target = 1;
  let label = "";
  if (goal.kind === "checklist") {
    current = goal.milestonesDone ?? 0;
    target = Math.max(1, goal.milestonesTotal ?? 0);
    label = `${current} of ${target}`;
  } else if (goal.kind === "counter") {
    current = goal.counterValue ?? 0;
    target = Math.max(1, goal.target ?? 1);
    label = `${formatNumber(current)} of ${formatNumber(target)}${unit ? ` ${unit}` : ""}`;
  } else {
    const p = recurringPace(goal.kind, goal.loggedPeriods, settings, asOf);
    current = p.done;
    target = p.threshold;
    label = `${p.done} of ${p.threshold} ${goal.kind === "weekly" ? "weeks" : "months"}`;
  }
  return { current, target, fraction: Math.max(0, Math.min(1, current / target)), label };
}

function formatNumber(n: number): string {
  return Number.isInteger(n) ? n.toLocaleString("en-US") : n.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** True when the square's target is reached and it may be submitted for review. */
export function canSubmit(
  goal: GoalInput,
  settings: Pick<YearSettings, "year" | "weeklyTarget" | "monthlyTarget">,
  asOf: string | Date,
): boolean {
  if (goal.status !== "active" && goal.status !== "returned") return false;
  if (goal.kind === "checklist") {
    const total = goal.milestonesTotal ?? 0;
    return total > 0 && (goal.milestonesDone ?? 0) >= total;
  }
  if (goal.kind === "counter") return (goal.counterValue ?? 0) >= (goal.target ?? Infinity);
  return recurringPace(goal.kind, goal.loggedPeriods, settings, asOf).targetMet;
}

// ---------------------------------------------------------------- board

export function isFreeCell(row: number, col: number, freeCells: Array<[number, number]> = DEFAULT_FREE_CELLS): boolean {
  return freeCells.some(([r, c]) => r === row && c === col);
}

/** Build the 5×5 grid (row-major) from goals + configured free cells. */
export function buildGrid(goals: GoalInput[], freeCells: Array<[number, number]> = DEFAULT_FREE_CELLS): Cell[][] {
  const grid: Cell[][] = [];
  for (let r = 1; r <= 5; r++) {
    const row: Cell[] = [];
    for (let c = 1; c <= 5; c++) {
      const free = isFreeCell(r, c, freeCells);
      row.push({ row: r, col: c, free, goal: free ? undefined : goals.find((g) => g.row === r && g.col === c) });
    }
    grid.push(row);
  }
  return grid;
}

/** A square is marked iff it is free or its goal is approved. */
export function isMarked(cell: Cell): boolean {
  return cell.free || cell.goal?.status === "approved";
}

export type LineKind = "row" | "col" | "diag";
export interface BingoLine {
  kind: LineKind;
  /** row/col number 1..5; diag 1 = top-left→bottom-right, 2 = top-right→bottom-left */
  index: number;
  cells: Array<[number, number]>;
}

export function allLines(): BingoLine[] {
  const lines: BingoLine[] = [];
  for (let i = 1; i <= 5; i++) {
    lines.push({ kind: "row", index: i, cells: [1, 2, 3, 4, 5].map((c) => [i, c] as [number, number]) });
  }
  for (let i = 1; i <= 5; i++) {
    lines.push({ kind: "col", index: i, cells: [1, 2, 3, 4, 5].map((r) => [r, i] as [number, number]) });
  }
  lines.push({ kind: "diag", index: 1, cells: [1, 2, 3, 4, 5].map((k) => [k, k] as [number, number]) });
  lines.push({ kind: "diag", index: 2, cells: [1, 2, 3, 4, 5].map((k) => [k, 6 - k] as [number, number]) });
  return lines;
}

/** Detect all completed lines among the 12 possible (5 rows, 5 cols, 2 diagonals). */
export function detectBingoLines(marked: boolean[][]): BingoLine[] {
  return allLines().filter((line) => line.cells.every(([r, c]) => marked[r - 1]?.[c - 1] === true));
}

export function markedMatrix(grid: Cell[][]): boolean[][] {
  return grid.map((row) => row.map(isMarked));
}

export function lineKey(l: BingoLine): string {
  return `${l.kind}-${l.index}`;
}

/** Lines present in `after` but not in `before` — used to celebrate a new bingo. */
export function newLines(before: BingoLine[], after: BingoLine[]): BingoLine[] {
  const seen = new Set(before.map(lineKey));
  return after.filter((l) => !seen.has(lineKey(l)));
}

export const GOALS_PER_BOARD = 22;

export interface BoardSummary {
  approved: number;
  totalGoals: number; // always 22 for a standard board; free spaces excluded
  completionPct: number;
  bingos: BingoLine[];
  blackout: boolean;
}

export function summarizeBoard(goals: GoalInput[], freeCells: Array<[number, number]> = DEFAULT_FREE_CELLS): BoardSummary {
  const grid = buildGrid(goals, freeCells);
  const totalGoals = 25 - freeCells.length; // 22: free spaces never count toward completion
  const approved = grid.flat().filter((c) => !c.free && c.goal?.status === "approved").length;
  const bingos = detectBingoLines(markedMatrix(grid));
  return {
    approved,
    totalGoals,
    completionPct: totalGoals === 0 ? 0 : Math.round((approved / totalGoals) * 100),
    bingos,
    blackout: approved === totalGoals && totalGoals > 0,
  };
}

// ---------------------------------------------------------------- health

export type HealthLabel = "on_track" | "needs_attention" | "behind" | "not_started";

export interface Health {
  due: number;
  met: number;
  score: number | null; // 0..1, null when nothing is due
  pct: number | null;
  label: HealthLabel;
}

export const HEALTH_META: Record<HealthLabel, { label: string; tone: string }> = {
  on_track: { label: "On track", tone: "green" },
  needs_attention: { label: "Needs attention", tone: "yellow" },
  behind: { label: "Behind", tone: "red" },
  not_started: { label: "Not started", tone: "gray" },
};

/**
 * Group health is based on goals CURRENTLY DUE (spec §4):
 *  - due = one-time goals whose deadline has passed + recurring goals with ≥1 elapsed period
 *  - met = approved, or (recurring and on pace)
 */
export function groupHealth(goals: GoalInput[], settings: YearSettings, asOf: string | Date): Health {
  const today = toUtcDate(asOf).getTime();
  let due = 0;
  let met = 0;
  for (const g of goals) {
    if (isRecurring(g.kind)) {
      const p = recurringPace(g.kind, g.loggedPeriods, settings, asOf);
      if (p.elapsed < 1) continue;
      due++;
      if (g.status === "approved" || p.onPace) met++;
    } else {
      if (!g.deadline || toUtcDate(g.deadline).getTime() >= today) continue;
      due++;
      if (g.status === "approved") met++;
    }
  }
  if (due === 0) return { due, met, score: null, pct: null, label: "not_started" };
  const score = met / due;
  const pct = Math.round(score * 100);
  const label: HealthLabel =
    pct >= settings.onTrackPct ? "on_track" : pct >= settings.attentionPct ? "needs_attention" : "behind";
  return { due, met, score, pct, label };
}

// ---------------------------------------------------------------- points & participation

export function groupPoints(
  input: { approvedGoals: number; bingos: number; recurringLogs: number },
  cfg: PointsConfig = DEFAULT_POINTS,
): number {
  return (
    input.approvedGoals * cfg.perApprovedGoal + input.bingos * cfg.perBingo + input.recurringLogs * cfg.perRecurringLog
  );
}

export interface Activity {
  profileId: string;
  at: string; // ISO timestamp
}

export interface Participation {
  windowDays: number;
  totalMembers: number;
  activeMembers: number;
  pct: number;
  byProfile: Record<string, number>;
}

/** Share of members with ≥1 contribution in the trailing window ending at `asOf` (inclusive). */
export function participation(
  memberIds: string[],
  activities: Activity[],
  asOf: string | Date,
  windowDays = 30,
): Participation {
  const end = toUtcDate(asOf).getTime() + DAY_MS; // include all of asOf day
  const start = end - windowDays * DAY_MS;
  const members = new Set(memberIds);
  const byProfile: Record<string, number> = {};
  for (const a of activities) {
    const t = new Date(a.at).getTime();
    if (t < start || t >= end || !members.has(a.profileId)) continue;
    byProfile[a.profileId] = (byProfile[a.profileId] ?? 0) + 1;
  }
  const activeMembers = Object.keys(byProfile).length;
  return {
    windowDays,
    totalMembers: members.size,
    activeMembers,
    pct: members.size === 0 ? 0 : Math.round((activeMembers / members.size) * 100),
    byProfile,
  };
}

// ---------------------------------------------------------------- badges

export type GroupBadge =
  | "first_strike"
  | "iron_sharpens_iron"
  | "innovation_award"
  | "kingdom_impact"
  | "consistency_champion"
  | "blackout_champion";

export type IndividualBadge = "first_step" | "stepped_up" | "faithful_servant" | "shepherd";

export const BADGE_META: Record<GroupBadge | IndividualBadge, { name: string; description: string; icon: string }> = {
  first_strike: { name: "First Strike", description: "First bingo of the year", icon: "🎯" },
  iron_sharpens_iron: { name: "Iron Sharpens Iron", description: "Helped another group's approved event", icon: "⚔️" },
  innovation_award: { name: "Innovation Award", description: "Granted by leadership for a fresh idea", icon: "💡" },
  kingdom_impact: { name: "Kingdom Impact", description: "Every Impact goal completed", icon: "👑" },
  consistency_champion: { name: "Consistency Champion", description: "All recurring squares on pace", icon: "🔥" },
  blackout_champion: { name: "Blackout Champion", description: "All 22 goals completed", icon: "🏆" },
  first_step: { name: "First Step", description: "First contribution logged", icon: "👣" },
  stepped_up: { name: "Stepped Up", description: "Volunteered for a goal", icon: "🙋" },
  faithful_servant: { name: "Faithful Servant", description: "15+ contributions", icon: "🛡️" },
  shepherd: { name: "Shepherd", description: "Leads a group", icon: "🧭" },
};

export function computedGroupBadges(
  goals: GoalInput[],
  settings: YearSettings,
  asOf: string | Date,
  opts: { helpedApprovedEvent?: boolean; impactCategory?: string; freeCells?: Array<[number, number]> } = {},
): GroupBadge[] {
  const summary = summarizeBoard(goals, opts.freeCells);
  const badges: GroupBadge[] = [];
  if (summary.bingos.length > 0) badges.push("first_strike");
  if (opts.helpedApprovedEvent) badges.push("iron_sharpens_iron");
  const impact = goals.filter((g) => g.category === (opts.impactCategory ?? "Impact"));
  if (impact.length > 0 && impact.every((g) => g.status === "approved")) badges.push("kingdom_impact");
  const recurring = goals.filter((g) => isRecurring(g.kind));
  const recurringPaces = recurring.map((g) =>
    g.status === "approved" ? null : recurringPace(g.kind as "weekly" | "monthly", g.loggedPeriods, settings, asOf),
  );
  if (
    recurring.length > 0 &&
    recurringPaces.some((p) => p === null || p.elapsed > 0) &&
    recurringPaces.every((p) => p === null || p.onPace)
  ) {
    badges.push("consistency_champion");
  }
  if (summary.blackout) badges.push("blackout_champion");
  return badges;
}

export function computedIndividualBadges(input: {
  contributions: number;
  volunteered: number;
  leadsGroup: boolean;
}): IndividualBadge[] {
  const b: IndividualBadge[] = [];
  if (input.contributions >= 1) b.push("first_step");
  if (input.volunteered >= 1) b.push("stepped_up");
  if (input.contributions >= 15) b.push("faithful_servant");
  if (input.leadsGroup) b.push("shepherd");
  return b;
}
