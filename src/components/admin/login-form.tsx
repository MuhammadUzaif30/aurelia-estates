"use client";

import { useActionState } from "react";
import { login, type LoginState } from "@/app/admin/actions/auth";
import { controlClass, primaryButton } from "@/components/admin/fields";
import { useHydrated } from "@/lib/use-hydrated";

export function LoginForm() {
  const [state, action, pending] = useActionState<LoginState, FormData>(login, {});
  const hydrated = useHydrated();
  return (
    // Works without JS too (progressive enhancement); data-hydrated lets tests wait for React
    <form action={action} className="space-y-5" noValidate data-hydrated={hydrated || undefined}>
      <div className="space-y-1.5">
        <label htmlFor="email" className="field-label">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          defaultValue={state.email}
          className={controlClass}
        />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="password" className="field-label">
          Password
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={controlClass} />
      </div>
      {state.error && (
        <p className="text-sm text-destructive" role="alert">
          {state.error}
        </p>
      )}
      <button type="submit" disabled={pending} className={`${primaryButton} w-full py-3`}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
