import ExcelJS from "exceljs";
import { NextResponse, type NextRequest } from "next/server";
import { getSupabase, getViewer, getYear, loadMinistry } from "@/lib/data";

/**
 * Goal-import template. Pre-filled with the year's current goals, so an admin can
 * download → edit in Excel → re-import (with "replace existing") as a round trip.
 */
export async function GET(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer?.isAdmin) return NextResponse.json({ error: "Leadership only" }, { status: 403 });
  const year = await getYear(req.nextUrl.searchParams.get("year") ?? undefined);
  if (!year) return NextResponse.json({ error: "No year" }, { status: 404 });
  const supabase = await getSupabase();
  const boards = await loadMinistry(year.id);
  const { data: ms } = await supabase.from("goal_milestones").select("goal_id, label, position").order("position");

  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Goals");
  ws.addRow(["Group", "Row", "Col", "Category", "Timeline", "Title", "Description", "Why it matters", "Kind", "Target", "Unit", "Deadline", "Completion requirements", "Evidence types", "Milestones", "Sensitive"]);
  ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF123C59" } };
  ws.views = [{ state: "frozen", ySplit: 1 }];
  for (const b of boards)
    for (const g of [...b.goals].sort((x, y) => x.row - y.row || x.col - y.col))
      ws.addRow([
        b.group.short_name, g.row, g.col, g.category, g.timeline, g.title, g.description ?? "", g.why_it_matters ?? "", g.kind,
        g.target ?? "", g.unit ?? "", g.deadline ?? "", g.completion_requirements ?? "", g.evidence_types.join(", "),
        (ms ?? []).filter((m) => m.goal_id === g.id).map((m) => m.label).join("; "), g.sensitive ? "yes" : "",
      ]);
  ws.columns.forEach((c, i) => (c.width = [14, 5, 5, 18, 10, 40, 40, 30, 10, 8, 10, 12, 30, 20, 40, 9][i] ?? 15));
  const help = wb.addWorksheet("How to use");
  [
    "One row per goal (22 per board). Row 1-5 = Annual, Midyear, First quarter, Weekly, Monthly. Col 1-5 = the board's categories.",
    "Leave the 3 free-space cells out.",
    "Kind: checklist | counter | weekly | monthly. Counter goals need a Target. Weekly/monthly targets come from the year settings (48/52, 10/12).",
    "Milestones: separate with ';'. Empty → Plan approved; Work completed; Evidence uploaded.",
    "Deadline: YYYY-MM-DD. Empty → Dec 31 / Jun 30 / Mar 31 by row.",
    "Sensitive: 'yes' for evangelism/financial goals (counts and anonymous feedback only).",
    "Import in Admin → Import goals. Tick 'Replace existing' to overwrite squares that already have a goal.",
  ].forEach((t) => help.addRow([t]));
  help.getColumn(1).width = 120;
  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="marksmen-goals-${year.year}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
