"use client";
import { useActionState } from "react";
import { enterWithCode, type CodeState } from "@/app/actions/auth";

export function LoginForms({ next, savedName }: { next: string; savedName: string }) {
  const [state, action, pending] = useActionState<CodeState, FormData>(enterWithCode, undefined);

  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {state?.error && (
        <p role="alert" className="rounded-lg p-3 text-sm font-semibold tone-red">
          {state.error}
        </p>
      )}
      <div>
        <label className="label" htmlFor="code">Access code</label>
        <input
          className="input text-center font-display text-2xl uppercase tracking-[0.3em]"
          id="code"
          name="code"
          autoComplete="off"
          autoCapitalize="characters"
          spellCheck={false}
          inputMode="text"
          maxLength={40}
          placeholder="XXXX-XXXX"
          aria-describedby="code-help"
          required
        />
        <p id="code-help" className="mt-1 text-xs text-black/70 dark:text-white/70">
          Your group leader gives you this code. It decides what you can do in the app.
        </p>
      </div>
      <div>
        <label className="label" htmlFor="name">Your name</label>
        <input
          className="input"
          id="name"
          name="name"
          autoComplete="name"
          defaultValue={savedName}
          maxLength={60}
          aria-describedby="name-help"
          required
        />
        <p id="name-help" className="mt-1 text-xs text-black/70 dark:text-white/70">
          First name and last initial, e.g. &ldquo;James T.&rdquo; Use the same name every time so your work is credited to you.
        </p>
      </div>
      <button className="btn-gold w-full" disabled={pending}>
        {pending ? "Checking…" : "Enter Marksmen HQ"}
      </button>
    </form>
  );
}
