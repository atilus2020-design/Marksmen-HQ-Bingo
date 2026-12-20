import ExcelJS from "exceljs";
import { NextResponse, type NextRequest } from "next/server";
import { STATUS_META, TIMELINES } from "@/lib/bingo/types";
import { asOfFor, getProfilesMap, getSupabase, getViewer, getYear, loadMinistry } from "@/lib/data";
import { periodTable } from "@/lib/reporting";

/** Excel export. Runs as the signed-in user, so RLS limits what ends up in the file. */
export async function GET(req: NextRequest) {
  const viewer = await getViewer();
  if (!viewer) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  const year = await getYear(req.nextUrl.searchParams.get("year") ?? undefined);
  if (!year) return NextResponse.json({ error: "No year" }, { status: 404 });
  const supabase = await getSupabase();
  const boards = await loadMinistry(year.id);
  const asOf = asOfFor(year);
  const profiles = await getProfilesMap();

  const wb = new ExcelJS.Workbook();
  wb.creator = "Marksmen HQ";
  wb.created = new Date();
  const style = (ws: ExcelJS.Worksheet) => {
    ws.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
    ws.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF123C59" } };
    ws.columns.forEach((c) => (c.width = 18));
    ws.views = [{ state: "frozen", ySplit: 1 }];
  };
  for (const t of periodTable(boards, year, asOf)) {
    const ws = wb.addWorksheet(t.title.split(":")[0].split("(")[0].trim().slice(0, 31));
    ws.addRow(t.header);
    t.rows.forEach((r) => ws.addRow(r));
    style(ws);
  }
  const goals = wb.addWorksheet("Goals");
  goals.addRow(["Group", "Row", "Col", "Category", "Timeline", "Title", "Kind", "Status", "Progress", "Deadline", "Assignee"]);
  for (const b of boards)
    for (const g of [...b.goals].sort((x, y) => x.row - y.row || x.col - y.col))
      goals.addRow([
        b.group.short_name, g.row, g.col, g.category, TIMELINES[g.row - 1].label, g.title, g.kind, STATUS_META[g.squareStatus].label,
        g.kind === "counter" ? `${g.counter_value}/${g.target}` : g.kind === "checklist" ? `${g.milestonesDone}/${g.milestonesTotal}` : `${g.loggedPeriods.length} periods`,
        g.deadline ?? "", g.assignee_profile_id ? profiles.get(g.assignee_profile_id)?.full_name ?? "" : "Team",
      ]);
  style(goals);

  if (!viewer.isTech) {
    const { data: reports } = await supabase.from("weekly_reports").select("group_id, week, attendance, wins, needs_help, submitted_by, at").eq("year_id", year.id).order("week");
    const ws = wb.addWorksheet("Weekly reports");
    ws.addRow(["Group", "Week", "Attendance", "Wins", "Needs help", "Submitted by", "At"]);
    for (const r of reports ?? []) ws.addRow([boards.find((b) => b.group.id === r.group_id)?.group.short_name, r.week, r.attendance, r.wins, r.needs_help, profiles.get(r.submitted_by)?.full_name ?? "", r.at]);
    style(ws);
    const { data: fin } = await supabase.from("finance_entries").select("group_id, type, amount, description, date, status").order("date");
    const wf = wb.addWorksheet("Finances");
    wf.addRow(["Group", "Type", "Amount", "Description", "Date", "Status"]);
    for (const f of fin ?? []) wf.addRow([boards.find((b) => b.group.id === f.group_id)?.group.short_name, f.type, Number(f.amount), f.description, f.date, f.status]);
    style(wf);
  }

  const buf = await wb.xlsx.writeBuffer();
  return new NextResponse(buf as ArrayBuffer, {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="marksmen-hq-${year.year}-report.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
}
