/**
 * Pure parser for the goal-import workbook (no I/O; unit tested).
 *
 * Supported layout — a sheet named "Goals" with a header row (case-insensitive):
 *   Group | Row | Col | Category | Timeline | Title | Description | Why it matters | Kind |
 *   Target | Unit | Deadline | Completion requirements | Evidence types | Milestones | Sensitive
 *
 * - Group: the group's short name or full name.
 * - Kind: checklist | counter | weekly | monthly (defaults from the row: 4 → weekly, 5 → monthly, else checklist).
 * - Milestones: separated by ";" (checklist only). Empty → Plan approved / Work completed / Evidence uploaded.
 * - Deadline: YYYY-MM-DD or an Excel date. Empty → timeline default (Dec 31 / Jun 30 / Mar 31).
 */
import { z } from "zod";
import type { GoalKind, Timeline } from "./bingo/types";

export interface ParsedGoal {
  group: string;
  row: number;
  col: number;
  category?: string;
  timeline: Timeline;
  title: string;
  description?: string;
  why_it_matters?: string;
  kind: GoalKind;
  target?: number;
  unit?: string;
  deadline?: string | null;
  completion_requirements?: string;
  evidence_types: string[];
  milestones: string[];
  sensitive: boolean;
}

const TIMELINE_BY_ROW: Timeline[] = ["annual", "midyear", "q1", "weekly", "monthly"];
const ALIASES: Record<string, Timeline> = {
  annual: "annual",
  year: "annual",
  midyear: "midyear",
  "mid-year": "midyear",
  "mid year": "midyear",
  q1: "q1",
  "first quarter": "q1",
  quarter: "q1",
  weekly: "weekly",
  monthly: "monthly",
};

function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as { text?: string; richText?: { text: string }[]; result?: unknown };
    if (o.richText) return o.richText.map((r) => r.text).join("");
    if (o.text) return String(o.text);
    if (o.result !== undefined) return cellText(o.result);
  }
  return String(v).trim();
}

function excelDate(v: unknown): string | null {
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  const s = cellText(v);
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  if (/^\d+(\.\d+)?$/.test(s)) {
    const d = new Date(Date.UTC(1899, 11, 30) + Number(s) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  const m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2,4})$/);
  if (m) {
    const y = m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3]);
    return `${y}-${m[1].padStart(2, "0")}-${m[2].padStart(2, "0")}`;
  }
  return null;
}

const rowSchema = z.object({
  group: z.string().min(1, "Group is required"),
  row: z.number().int().min(1).max(5),
  col: z.number().int().min(1).max(5),
  title: z.string().min(1, "Title is required").max(200),
});

export function defaultDeadline(timeline: Timeline, year: number): string | null {
  if (timeline === "annual") return `${year}-12-31`;
  if (timeline === "midyear") return `${year}-06-30`;
  if (timeline === "q1") return `${year}-03-31`;
  return null;
}

export function parseGoalRows(rows: unknown[][], year: number): { goals: ParsedGoal[]; errors: string[] } {
  const errors: string[] = [];
  const goals: ParsedGoal[] = [];
  if (rows.length === 0) return { goals, errors: ["The sheet is empty."] };
  const header = rows[0].map((h) => cellText(h).toLowerCase().replace(/[^a-z]/g, ""));
  const idx = (...names: string[]) => header.findIndex((h) => names.includes(h));
  const col = {
    group: idx("group", "team"),
    row: idx("row"),
    col: idx("col", "column"),
    category: idx("category"),
    timeline: idx("timeline"),
    title: idx("title", "goal", "name"),
    description: idx("description"),
    why: idx("whyitmatters", "why"),
    kind: idx("kind", "type"),
    target: idx("target"),
    unit: idx("unit"),
    deadline: idx("deadline", "due", "duedate"),
    req: idx("completionrequirements", "requirements"),
    evidence: idx("evidencetypes", "evidence"),
    milestones: idx("milestones", "checklist", "steps"),
    sensitive: idx("sensitive"),
  };
  for (const required of ["group", "row", "col", "title"] as const) {
    if (col[required] < 0) errors.push(`Missing column: ${required}`);
  }
  if (errors.length) return { goals, errors };

  const seen = new Set<string>();
  rows.slice(1).forEach((r, i) => {
    const line = i + 2;
    const get = (k: keyof typeof col) => (col[k] >= 0 ? cellText(r[col[k]]) : "");
    if (r.every((c) => cellText(c) === "")) return;
    const base = rowSchema.safeParse({ group: get("group"), row: Number(get("row")), col: Number(get("col")), title: get("title") });
    if (!base.success) {
      errors.push(`Row ${line}: ${base.error.issues[0].path.join(".")} ${base.error.issues[0].message}`);
      return;
    }
    const { group, row, col: c, title } = base.data;
    const key = `${group.toLowerCase()}-${row}-${c}`;
    if (seen.has(key)) {
      errors.push(`Row ${line}: duplicate square (${group}, row ${row}, col ${c})`);
      return;
    }
    seen.add(key);
    const timeline = ALIASES[get("timeline").toLowerCase()] ?? TIMELINE_BY_ROW[row - 1];
    const kindRaw = get("kind").toLowerCase();
    const kind: GoalKind = (["checklist", "counter", "weekly", "monthly"] as const).includes(kindRaw as GoalKind)
      ? (kindRaw as GoalKind)
      : timeline === "weekly"
        ? "weekly"
        : timeline === "monthly"
          ? "monthly"
          : "checklist";
    const targetNum = Number(get("target").replace(/[$,]/g, ""));
    if (kind === "counter" && !(targetNum > 0)) {
      errors.push(`Row ${line}: counter goals need a positive Target`);
      return;
    }
    const recurring = kind === "weekly" || kind === "monthly";
    const ms = get("milestones").split(/;|\n/).map((s) => s.trim()).filter(Boolean);
    goals.push({
      group,
      row,
      col: c,
      category: get("category") || undefined,
      timeline,
      title,
      description: get("description") || undefined,
      why_it_matters: get("why") || undefined,
      kind,
      target: kind === "counter" ? targetNum : undefined,
      unit: get("unit") || undefined,
      deadline: recurring ? null : (col.deadline >= 0 ? excelDate(r[col.deadline]) : null) ?? defaultDeadline(timeline, year),
      completion_requirements: get("req") || undefined,
      evidence_types: get("evidence").split(/[,;]/).map((s) => s.trim()).filter(Boolean),
      milestones: kind === "checklist" ? (ms.length ? ms : ["Plan approved", "Work completed", "Evidence uploaded"]) : [],
      sensitive: /^(y|yes|true|1|x)$/i.test(get("sensitive")),
    });
  });
  return { goals, errors };
}
