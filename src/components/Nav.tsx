"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

export interface NavItem {
  href: string;
  label: string;
  primary?: boolean;
  badge?: number;
}

/**
 * Main navigation. Render it twice with different variants: "desktop" is the full row of
 * links (wide screens only), "mobile" is the ☰ button and its drop-down (narrow screens only).
 */
export function Nav({ items, variant }: { items: NavItem[]; variant: "desktop" | "mobile" }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const active = (href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(href + "/"));
  if (variant === "desktop") {
    return (
      <nav aria-label="Main" className="hidden lg:block">
        <ul className="flex flex-wrap gap-1">
          {items.map((i) => (
            <li key={i.href}>
              <Link
                href={i.href}
                aria-current={active(i.href) ? "page" : undefined}
                className={`flex min-h-tap items-center rounded-md px-3 text-sm font-semibold ${
                  active(i.href) ? "bg-white/10 text-gold shadow-[inset_0_-3px_0_#D4A843]" : "text-white/90 hover:bg-white/10"
                }`}
              >
                {i.label}
                {i.badge ? <span className="chip ml-1 bg-gold text-navy-900">{i.badge}</span> : null}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    );
  }
  return (
    <>
      <div className="lg:hidden">
        <button
          type="button"
          className="btn min-w-tap text-white"
          aria-expanded={open}
          aria-controls="mobile-menu"
          onClick={() => setOpen((o) => !o)}
        >
          <span aria-hidden="true">{open ? "✕" : "☰"}</span>
          <span className="sr-only">{open ? "Close menu" : "Open menu"}</span>
        </button>
      </div>
      {open && (
        <nav id="mobile-menu" aria-label="Main" className="absolute inset-x-0 top-full z-40 bg-navy-900 shadow-xl lg:hidden">
          <ul className="grid grid-cols-2 gap-1 p-3">
            {items.map((i) => (
              <li key={i.href}>
                <Link
                  href={i.href}
                  onClick={() => setOpen(false)}
                  aria-current={active(i.href) ? "page" : undefined}
                  className={`flex min-h-tap items-center rounded-md px-3 text-sm font-semibold ${
                    active(i.href) ? "bg-white/10 text-gold" : "text-white"
                  }`}
                >
                  {i.label}
                  {i.badge ? <span className="chip ml-1 bg-gold text-navy-900">{i.badge}</span> : null}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </>
  );
}

export function BottomNav({ items }: { items: NavItem[] }) {
  const path = usePathname();
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <nav aria-label="Quick" className="no-print fixed inset-x-0 bottom-0 z-30 border-t border-white/10 bg-navy-900 pb-[env(safe-area-inset-bottom)] lg:hidden">
      <ul className="grid grid-cols-4">
        {items.map((i) => (
          <li key={i.href}>
            <Link
              href={i.href}
              aria-current={active(i.href) ? "page" : undefined}
              className={`flex min-h-[52px] flex-col items-center justify-center text-[11px] font-semibold uppercase tracking-wide ${
                active(i.href) ? "text-gold shadow-[inset_0_3px_0_#D4A843]" : "text-white/85"
              }`}
            >
              {i.label}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
