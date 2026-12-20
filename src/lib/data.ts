import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  type BoardSummary,
  type Health,
  computedGroupBadges,
  deriveStatus,
  groupHealth,
  groupPoints,
  summarizeBoard,
} from "@/lib/bingo/calc";
import type { GoalInput, GoalKind, SquareStatus, Timeline, WorkflowStatus, YearSettings } from "@/lib/bingo/types";

export type AppRole = "admin" | "leader" | "member" | "tech";

export interface Profile {
  id: string;
  user_id: string | null;
  full_name: string;
  email: string | null;
  avatar_url: string | null;
  skills: string[];
  bio: string | null;
  role: AppRole;
  active: boolean;
  is_sample: boolean;
  access_code_id: string | null;
}

export interface Membership {
  group_id: string;
  profile_id: string;
  is_leader: boolean;
}

export interface Viewer {
  profile: Profile;
  memberships: Membership[];
  isAdmin: boolean;
  isTech: boolean;
  leaderOf: string[];
  memberOf: string[];
  canLead: (groupId: string) => boolean;
  inGroup: (groupId: string) => boolean;
}

export interface Group {
  id: string;
  name: string;
  short_name: string;
  purpose: string | null;
  color: string;
  sort_order: number;
  is_leadership: boolean;
  active: boolean;
}

export interface YearRow {
  id: string;
  year: number;
  as_of_override: string | null;
  weekly_target: number;
  monthly_target: number;
  on_track_pct: number;
  attention_pct: number;
  points_per_goal: number;
  points_per_bingo: number;
  points_per_log: number;
  is_current: boolean;
}

export interface GoalRow {
  id: string;
  board_id: string;
  row: number;
  col: number;
  category: string;
  timeline: Timeline;
  title: string;
  description: string | null;
  why_it_matters: string | null;
  kind: GoalKind;
  target: number | null;
  unit: string | null;
  deadline: string | null;
  completion_requirements: string | null;
  evidence_types: string[];
  requires_approval: boolean;
  sensitive: boolean;
  assignee_type: "team" | "member";
  assignee_profile_id: string | null;
  status: WorkflowStatus;
  counter_value: number;
  // derived (not stored)
  loggedPeriods: number[];
  milestonesDone: number;
  milestonesTotal: number;
  volunteers: number;
  squareStatus: SquareStatus;
  input: GoalInput;
}

export interface BoardData {
  group: Group;
  board: { id: string; categories: string[]; free_cells: Array<[number, number]> };
  goals: GoalRow[];
  summary: BoardSummary;
  health: Health;
  points: number;
  recurringLogs: number;
  badges: string[];
}

export const getSupabase = cache(async () => createClient());

const codeStillValid = cache(async (): Promise<boolean> => {
  const { data } = await (await getSupabase()).rpc("my_code_ok");
  return data === true;
});

export const getViewer = cache(async (): Promise<Viewer | null> => {
  const supabase = await getSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return null;
  const { data: profile } = await supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle();
  if (!profile) return null;
  // People who entered with an access code lose access when that code is changed or turned off.
  if (profile.access_code_id && !(await codeStillValid())) return null;
  const { data: memberships } = await supabase
    .from("group_memberships")
    .select("group_id, profile_id, is_leader")
    .eq("profile_id", profile.id);
  const ms = (memberships ?? []) as Membership[];
  const isAdmin = profile.role === "admin" && profile.active;
  const isTech = profile.role === "tech";
  const leaderOf = isTech ? [] : ms.filter((m) => m.is_leader).map((m) => m.group_id);
  const memberOf = isTech ? [] : ms.map((m) => m.group_id);
  return {
    profile: profile as Profile,
    memberships: ms,
    isAdmin,
    isTech,
    leaderOf,
    memberOf,
    canLead: (g) => isAdmin || leaderOf.includes(g),
    inGroup: (g) => isAdmin || memberOf.includes(g),
  };
});

/** Use at the top of every protected page. Defense in depth: RLS still applies. */
export async function requireViewer(): Promise<Viewer> {
  const v = await getViewer();
  if (!v) {
    const {
      data: { user },
    } = await (await getSupabase()).auth.getUser();
    redirect(user ? "/login?expired=1" : "/login");
  }
  if (!v.profile.active) redirect("/login?inactive=1");
  return v;
}

export async function requireAdmin(): Promise<Viewer> {
  const v = await requireViewer();
  if (!v.isAdmin) redirect("/?denied=admin");
  return v;
}

export const getYears = cache(async (): Promise<YearRow[]> => {
  const supabase = await getSupabase();
  const { data } = await supabase.from("years").select("*").order("year", { ascending: false });
  return (data ?? []) as YearRow[];
});

/** Selected year (?year=2027) or the current one. Historical years remain viewable. */
export async function getYear(param?: string | string[]): Promise<YearRow | null> {
  const years = await getYears();
  const wanted = Number(Array.isArray(param) ? param[0] : param);
  return years.find((y) => y.year === wanted) ?? years.find((y) => y.is_current) ?? years[0] ?? null;
}

const TZ = process.env.APP_TIMEZONE ?? "America/New_York";

export function todayIso(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** "Today" for all calculations: the admin as-of override (testing/demos) or the real date. */
export function asOfFor(year: YearRow): string {
  return year.as_of_override ?? todayIso();
}

export function settingsFor(year: YearRow): YearSettings {
  return {
    year: year.year,
    weeklyTarget: year.weekly_target,
    monthlyTarget: year.monthly_target,
    onTrackPct: year.on_track_pct,
    attentionPct: year.attention_pct,
  };
}

export const getGroups = cache(async (): Promise<Group[]> => {
  const supabase = await getSupabase();
  const { data } = await supabase.from("groups").select("*").eq("active", true).order("sort_order");
  return (data ?? []) as Group[];
});

/** Loads every board of a year with derived status, bingo lines, health and points. */
export const loadMinistry = cache(async (yearId: string): Promise<BoardData[]> => {
  const supabase = await getSupabase();
  const years = await getYears();
  const year = years.find((y) => y.id === yearId);
  if (!year) return [];
  const groups = await getGroups();
  const [{ data: boards }, { data: progress }, { data: helped }] = await Promise.all([
    supabase.from("boards").select("id, group_id, categories, free_cells").eq("year_id", yearId),
    supabase.rpc("board_progress", {}),
    // "Iron Sharpens Iron": a group accepted a help request on another group's approved/completed event this year.
    supabase
      .from("event_help_requests")
      .select("group_id, events!inner(group_id, status, date)")
      .eq("accepted", true)
      .in("events.status", ["approved", "completed"])
      .gte("events.date", `${year.year}-01-01`)
      .lte("events.date", `${year.year}-12-31`),
  ]);
  const helpers = new Set(
    ((helped ?? []) as unknown as { group_id: string; events: { group_id: string } }[]).filter((h) => h.events.group_id !== h.group_id).map((h) => h.group_id),
  );
  const boardIds = (boards ?? []).map((b) => b.id);
  const { data: goals } = boardIds.length
    ? await supabase.from("goals").select("*").in("board_id", boardIds)
    : { data: [] as Record<string, unknown>[] };
  const prog = new Map<string, { logged_periods: number[]; milestones_done: number; milestones_total: number; volunteers: number }>(
    (progress ?? []).map((p: { goal_id: string; logged_periods: number[]; milestones_done: number; milestones_total: number; volunteers: number }) => [p.goal_id, p]),
  );
  const settings = settingsFor(year);
  const asOf = asOfFor(year);

  const out: BoardData[] = [];
  for (const group of groups) {
    const board = (boards ?? []).find((b) => b.group_id === group.id);
    if (!board) continue;
    const freeCells = (board.free_cells as Array<[number, number]>) ?? [];
    const rows: GoalRow[] = (goals ?? [])
      .filter((g) => g.board_id === board.id)
      .map((g) => {
        const p = prog.get(g.id as string);
        const input: GoalInput = {
          id: g.id as string,
          row: g.row as number,
          col: g.col as number,
          kind: g.kind as GoalKind,
          status: g.status as WorkflowStatus,
          deadline: g.deadline as string | null,
          target: g.target === null ? null : Number(g.target),
          counterValue: Number(g.counter_value ?? 0),
          milestonesDone: p?.milestones_done ?? 0,
          milestonesTotal: p?.milestones_total ?? 0,
          loggedPeriods: p?.logged_periods ?? [],
          category: g.category as string,
        };
        return {
          ...(g as unknown as GoalRow),
          target: input.target ?? null,
          counter_value: input.counterValue ?? 0,
          loggedPeriods: input.loggedPeriods ?? [],
          milestonesDone: input.milestonesDone ?? 0,
          milestonesTotal: input.milestonesTotal ?? 0,
          volunteers: p?.volunteers ?? 0,
          squareStatus: deriveStatus(input, settings, asOf),
          input,
        };
      });
    const inputs = rows.map((r) => r.input);
    const summary = summarizeBoard(inputs, freeCells);
    const recurringLogs = rows.reduce((n, r) => n + (r.kind === "weekly" || r.kind === "monthly" ? r.loggedPeriods.length : 0), 0);
    out.push({
      group,
      board: { id: board.id, categories: board.categories as string[], free_cells: freeCells },
      goals: rows,
      summary,
      health: groupHealth(inputs, settings, asOf),
      recurringLogs,
      points: groupPoints(
        { approvedGoals: summary.approved, bingos: summary.bingos.length, recurringLogs },
        { perApprovedGoal: year.points_per_goal, perBingo: year.points_per_bingo, perRecurringLog: year.points_per_log },
      ),
      badges: computedGroupBadges(inputs, settings, asOf, { impactCategory: "Impact", freeCells, helpedApprovedEvent: helpers.has(group.id) }),
    });
  }
  return out;
});

export async function getProfilesMap(): Promise<Map<string, Profile>> {
  const supabase = await getSupabase();
  const { data } = await supabase.from("profiles").select("*").eq("active", true).order("full_name");
  return new Map(((data ?? []) as Profile[]).map((p) => [p.id, p]));
}

export async function getAllMemberships(): Promise<Membership[]> {
  const supabase = await getSupabase();
  const { data } = await supabase.from("group_memberships").select("group_id, profile_id, is_leader");
  return (data ?? []) as Membership[];
}

export function fmtDate(d: string | null | undefined): string {
  if (!d) return "—";
  const [y, m, day] = d.slice(0, 10).split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day)).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
}

export function fmtMoney(n: number | string | null | undefined): string {
  return Number(n ?? 0).toLocaleString("en-US", { style: "currency", currency: "USD" });
}
