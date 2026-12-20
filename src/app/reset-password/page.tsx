"use client";
import { useActionState } from "react";
import { updatePassword } from "@/app/actions/auth";

export default function ResetPasswordPage() {
  const [state, action, pending] = useActionState<{ error?: string } | undefined, FormData>(updatePassword as never, undefined);
  return (
    <main id="main" className="mx-auto max-w-sm p-6">
      <h1 className="h1 mb-4">Choose a new password</h1>
      {state?.error && <p role="alert" className="mb-3 rounded-lg p-3 text-sm tone-red">{state.error}</p>}
      <form action={action} className="card space-y-3">
        <div>
          <label className="label" htmlFor="password">New password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={10} required />
        </div>
        <div>
          <label className="label" htmlFor="confirm">Confirm password</label>
          <input className="input" id="confirm" name="confirm" type="password" autoComplete="new-password" required />
        </div>
        <button className="btn-gold w-full" disabled={pending}>Save password</button>
      </form>
    </main>
  );
}
