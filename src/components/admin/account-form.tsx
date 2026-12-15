"use client";

import { useActionState, useTransition } from "react";
import { changePassword, type AccountFormState } from "@/app/admin/actions/account";
import { controlProps, Field, primaryButton } from "@/components/admin/fields";
import { PASSWORD_RULES } from "@/lib/password-policy";

export function AccountForm({ email }: { email: string }) {
  const [state, action] = useActionState<AccountFormState, FormData>(changePassword, {});
  const [pending, startTransition] = useTransition();
  const fe = state.fieldErrors ?? {};

  return (
    <form
      className="max-w-md space-y-5"
      noValidate
      // A transition rather than the action prop: a failed attempt keeps what was typed,
      // and success clears the fields below
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const data = new FormData(form);
        startTransition(async () => {
          await action(data);
        });
      }}
      key={state.message /* remount (empty fields) after a successful change */}
    >
      {/* Lets password managers save the new password against the right account */}
      <input type="email" name="username" autoComplete="username" value={email} readOnly hidden />
      <Field label="Current password" name="currentPassword" error={fe.currentPassword}>
        <input {...controlProps("currentPassword", fe.currentPassword)} type="password" autoComplete="current-password" required />
      </Field>
      <Field label="New password" name="newPassword" error={fe.newPassword}>
        <input {...controlProps("newPassword", fe.newPassword)} type="password" autoComplete="new-password" required />
      </Field>
      <ul className="-mt-2 list-disc space-y-0.5 pl-5 text-xs text-subtle">
        {PASSWORD_RULES.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <Field label="Confirm new password" name="confirmPassword" error={fe.confirmPassword}>
        <input {...controlProps("confirmPassword", fe.confirmPassword)} type="password" autoComplete="new-password" required />
      </Field>
      <div className="flex flex-wrap items-center gap-4" aria-live="polite">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Changing…" : "Change password"}
        </button>
        {!pending && state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        {!pending && !state.error && state.message && (
          <p role="status" className="text-sm text-subtle">
            {state.message}
          </p>
        )}
      </div>
    </form>
  );
}
