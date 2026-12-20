"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, type ReactNode } from "react";

/** Accessible modal shell for the goal detail panel: focus moves in, Escape closes. */
export function PanelShell({ title, closeHref, children }: { title: string; closeHref: string; children: ReactNode }) {
  const router = useRouter();
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") router.push(closeHref, { scroll: false });
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [closeHref, router]);
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/50" role="presentation">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="goal-panel-title"
        className="h-full w-full max-w-xl overflow-y-auto shadow-2xl"
        style={{ background: "var(--bg)" }}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-2 bg-navy p-3 text-white">
          <h2 id="goal-panel-title" ref={ref} tabIndex={-1} className="font-display text-xl font-bold uppercase leading-tight tracking-wide outline-none">
            {title}
          </h2>
          <Link href={closeHref} scroll={false} className="btn min-w-tap shrink-0 text-white" aria-label="Close goal details">
            ✕
          </Link>
        </div>
        <div className="space-y-4 p-3 pb-24 sm:p-4">{children}</div>
      </div>
    </div>
  );
}
