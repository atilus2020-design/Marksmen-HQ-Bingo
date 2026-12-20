import Link from "next/link";
import { buildGrid, lineKey } from "@/lib/bingo/calc";
import { STATUS_META, TIMELINES } from "@/lib/bingo/types";
import type { BoardData } from "@/lib/data";
import { STATUS_ICON } from "./ui";

/** Interactive 5×5 board. Stays 5×5 on phones with compact cells. */
export function BingoBoard({ data, hrefFor, compact = false }: { data: BoardData; hrefFor?: (goalId: string) => string; compact?: boolean }) {
  const grid = buildGrid(data.goals.map((g) => g.input), data.board.free_cells);
  const byId = new Map(data.goals.map((g) => [g.id, g]));
  const inLine = new Set<string>();
  for (const l of data.summary.bingos) for (const [r, c] of l.cells) inLine.add(`${r}-${c}`);
  const lineNames = data.summary.bingos.map(lineKey).join(", ");

  return (
    <div>
      <table className="w-full table-fixed border-separate border-spacing-1" aria-label={`${data.group.name} bingo board`}>
        {!compact && (
          <thead>
            <tr>
              <th scope="col" className="w-9 sm:w-20">
                <span className="sr-only">Timeline</span>
              </th>
              {data.board.categories.map((c) => (
                <th key={c} scope="col" className="rounded-md bg-navy px-0.5 py-1 text-center font-display text-[9px] font-medium uppercase leading-tight tracking-wide text-white sm:text-xs">
                  {c}
                </th>
              ))}
            </tr>
          </thead>
        )}
        <tbody>
          {grid.map((row, ri) => (
            <tr key={ri}>
              {!compact && (
                <th scope="row" className="text-left align-middle font-display text-[9px] uppercase leading-tight muted sm:text-xs">
                  <span className="sm:hidden">{TIMELINES[ri].short}</span>
                  <span className="hidden sm:inline">{TIMELINES[ri].label}</span>
                </th>
              )}
              {row.map((cell) => {
                const g = cell.goal ? byId.get(cell.goal.id) : undefined;
                const status = cell.free ? "free" : g?.squareStatus ?? "upcoming";
                const gold = inLine.has(`${cell.row}-${cell.col}`);
                const label = cell.free
                  ? "Free space"
                  : `${g?.title ?? "Empty square"}. ${STATUS_META[status].label}. ${data.board.categories[cell.col - 1]}, ${TIMELINES[cell.row - 1].label}.`;
                const inner = (
                  <div
                    className={`st-${status} relative flex aspect-square flex-col justify-between overflow-hidden rounded-md p-1 ${
                      gold ? "outline outline-[3px] outline-offset-0 outline-gold" : ""
                    } ${compact ? "" : "sm:p-2"}`}
                  >
                    <span aria-hidden="true" className="self-end text-[10px] font-bold leading-none sm:text-sm">
                      {STATUS_ICON[status]}
                    </span>
                    {!compact && (
                      <span className="line-clamp-3 text-[9px] font-semibold leading-tight sm:line-clamp-4 sm:text-xs">
                        {cell.free ? "FREE" : g?.title}
                      </span>
                    )}
                  </div>
                );
                return (
                  <td key={cell.col} className="p-0 align-top">
                    {cell.free || !g || !hrefFor ? (
                      <div role="img" aria-label={label}>{inner}</div>
                    ) : (
                      <Link href={hrefFor(g.id)} aria-label={label} className="block rounded-md focus-visible:outline-[3px]" scroll={false}>
                        {inner}
                      </Link>
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {data.summary.bingos.length > 0 && !compact && (
        <p className="sr-only">Completed lines: {lineNames}</p>
      )}
    </div>
  );
}

export function Legend() {
  const items = ["free", "upcoming", "in_progress", "submitted", "completed", "behind"] as const;
  return (
    <ul className="flex flex-wrap gap-2 text-xs" aria-label="Square color legend">
      {items.map((s) => (
        <li key={s} className={`chip st-${s}`}>
          <span aria-hidden="true">{STATUS_ICON[s]}</span>
          {STATUS_META[s].label}
        </li>
      ))}
      <li className="chip border-2 border-gold">Gold outline = completed line</li>
    </ul>
  );
}
