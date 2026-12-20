"use client";
import { useEffect, useState } from "react";

/** Celebrates a NEW bingo (count went up since last visit). Respects prefers-reduced-motion via CSS. */
export function Celebrate({ boardId, bingos, approved }: { boardId: string; bingos: number; approved: number }) {
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    const key = `mhq-board-${boardId}`;
    let prev: { bingos: number; approved: number } | null = null;
    try {
      prev = JSON.parse(localStorage.getItem(key) ?? "null");
      localStorage.setItem(key, JSON.stringify({ bingos, approved }));
    } catch {}
    if (!prev) return;
    if (bingos > prev.bingos) setMsg(bingos - prev.bingos > 1 ? `${bingos - prev.bingos} new BINGOS!` : "BINGO!");
    else if (approved > prev.approved) setMsg("Square completed!");
    const t = setTimeout(() => setMsg(null), 3500);
    return () => clearTimeout(t);
  }, [boardId, bingos, approved]);

  return (
    <div aria-live="polite" className="pointer-events-none">
      {msg && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          {Array.from({ length: 28 }).map((_, i) => (
            <span
              key={i}
              className="confetti-piece absolute top-0 h-3 w-2 animate-confetti rounded-sm"
              style={{ left: `${(i * 37) % 100}%`, background: i % 3 ? "#D4A843" : "#167DB0", animationDelay: `${(i % 7) * 0.12}s` }}
            />
          ))}
          <div className="animate-pop rounded-2xl bg-navy px-8 py-6 text-center shadow-2xl ring-4 ring-gold">
            <p className="font-display text-4xl font-bold uppercase tracking-widest text-gold">{msg}</p>
            <p className="mt-1 text-sm text-white">Iron sharpens iron. Keep pressing on.</p>
          </div>
        </div>
      )}
    </div>
  );
}
