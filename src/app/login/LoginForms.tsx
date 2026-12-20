"use client";
import { useActionState, useState } from "react";
import { sendMagicLink, sendPasswordReset, signInWithPassword } from "@/app/actions/auth";

type State = { error?: string; ok?: string } | undefined;

export function LoginForms({ next }: { next: string }) {
  const [mode, setMode] = useState<"password" | "magic" | "reset">("password");
  const [pwState, pwAction, pwPending] = useActionState<State, FormData>(signInWithPassword as never, undefined);
  const [mlState, mlAction, mlPending] = useActionState<State, FormData>(sendMagicLink as never, undefined);
  const [rsState, rsAction, rsPending] = useActionState<State, FormData>(sendPasswordReset as never, undefined);
  const state = mode === "password" ? pwState : mode === "magic" ? mlState : rsState;

  return (
    <div>
      <div role="tablist" aria-label="Sign-in method" className="mb-4 grid grid-cols-3 gap-1 rounded-lg bg-black/5 p-1 dark:bg-white/10">
        {(
          [
            ["password", "Password"],
            ["magic", "Email link"],
            ["reset", "Forgot?"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            role="tab"
            type="button"
            aria-selected={mode === k}
            className={`btn px-2 ${mode === k ? "bg-navy text-white" : ""}`}
            onClick={() => setMode(k)}
          >
            {l}
          </button>
        ))}
      </div>
      {state?.error && <p role="alert" className="mb-3 rounded-lg p-3 text-sm font-semibold tone-red">{state.error}</p>}
      {state?.ok && <p role="status" className="mb-3 rounded-lg p-3 text-sm font-semibold tone-green">{state.ok}</p>}

      {mode === "password" && (
        <form action={pwAction} className="space-y-3">
          <input type="hidden" name="next" value={next} />
          <div>
            <label className="label" htmlFor="email">Email</label>
            <input className="input" id="email" name="email" type="email" autoComplete="email" required />
          </div>
          <div>
            <label className="label" htmlFor="password">Password</label>
            <input className="input" id="password" name="password" type="password" autoComplete="current-password" required />
          </div>
          <button className="btn-gold w-full" disabled={pwPending}>{pwPending ? "Signing in…" : "Sign in"}</button>
        </form>
      )}
      {mode === "magic" && (
        <form action={mlAction} className="space-y-3">
          <input type="hidden" name="next" value={next} />
          <div>
            <label className="label" htmlFor="ml-email">Email</label>
            <input className="input" id="ml-email" name="email" type="email" autoComplete="email" required />
          </div>
          <button className="btn-gold w-full" disabled={mlPending}>Email me a sign-in link</button>
        </form>
      )}
      {mode === "reset" && (
        <form action={rsAction} className="space-y-3">
          <div>
            <label className="label" htmlFor="rs-email">Email</label>
            <input className="input" id="rs-email" name="email" type="email" autoComplete="email" required />
          </div>
          <button className="btn-gold w-full" disabled={rsPending}>Send password reset link</button>
        </form>
      )}
    </div>
  );
}
