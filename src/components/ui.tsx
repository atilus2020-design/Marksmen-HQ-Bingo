import type { ReactNode } from "react";
import { STATUS_META, type SquareStatus } from "@/lib/bingo/types";
import { HEALTH_META, type Health } from "@/lib/bingo/calc";

export const STATUS_ICON: Record<SquareStatus, string> = {
  free: "★",
  upcoming: "○",
  in_progress: "◐",
  submitted: "⧗",
  completed: "✓",
  behind: "!",
};

export function StatusChip({ status }: { status: SquareStatus }) {
  return (
    <span className={`chip st-${status}`}>
      <span aria-hidden="true">{STATUS_ICON[status]}</span>
      {STATUS_META[status].label}
    </span>
  );
}

export function HealthBadge({ health }: { health: Health }) {
  const meta = HEALTH_META[health.label];
  return (
    <span className={`chip tone-${meta.tone}`} title={`${health.met} of ${health.due} due goals met`}>
      {meta.label}
      {health.pct !== null ? ` · ${health.pct}%` : ""}
    </span>
  );
}

export function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="card flex flex-col gap-1">
      <span className="text-xs font-semibold uppercase tracking-wide muted">{label}</span>
      <span className="font-display text-3xl font-bold leading-none">{value}</span>
      {hint ? <span className="text-xs muted">{hint}</span> : null}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="h1">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm muted">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function ProgressBar({ value, label }: { value: number; label: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div>
      <div className="h-2.5 w-full overflow-hidden rounded-full bg-black/10 dark:bg-white/10" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label={label}>
        <div className="h-full rounded-full bg-marksmen" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return <p className="rounded-lg border border-dashed p-4 text-center text-sm muted" style={{ borderColor: "var(--border)" }}>{children}</p>;
}

export function Flash({ message, tone = "green" }: { message?: string | null; tone?: "green" | "red" }) {
  if (!message) return null;
  return (
    <p role="status" className={`mb-3 rounded-lg p-3 text-sm font-semibold ${tone === "green" ? "tone-green" : "tone-red"}`}>
      {message}
    </p>
  );
}
