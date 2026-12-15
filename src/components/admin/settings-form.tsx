"use client";

import { useActionState, useTransition } from "react";
import { saveSettings, type SettingsFormState } from "@/app/admin/actions/settings";
import { controlProps, Field, primaryButton } from "@/components/admin/fields";

type Values = { phone: string; whatsapp: string; email: string; officeAddress: string };

export function SettingsForm({ values, emailHint }: { values: Values; emailHint: string }) {
  const [state, action] = useActionState<SettingsFormState, FormData>(saveSettings, {});
  const [pending, startTransition] = useTransition();
  const fe = state.fieldErrors ?? {};

  return (
    <form
      className="max-w-3xl space-y-5"
      noValidate
      // Submitted in a transition rather than via the action prop, so a failed save
      // doesn't reset what the admin just typed
      onSubmit={(e) => {
        e.preventDefault();
        const data = new FormData(e.currentTarget);
        startTransition(() => action(data));
      }}
    >
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Phone" name="phone" error={fe.phone} hint="Shown in the header and footer. A Pakistani number, e.g. +92 51 1234567.">
          <input {...controlProps("phone", fe.phone)} type="tel" defaultValue={values.phone} required />
        </Field>
        <Field label="WhatsApp" name="whatsapp" error={fe.whatsapp} hint="The number buyers message from the site, e.g. +92 300 1234567.">
          <input {...controlProps("whatsapp", fe.whatsapp)} type="tel" defaultValue={values.whatsapp} required />
        </Field>
      </div>
      <Field label="Email" name="email" error={fe.email} hint={emailHint}>
        <input {...controlProps("email", fe.email)} type="email" defaultValue={values.email} required />
      </Field>
      <Field label="Office address" name="officeAddress" error={fe.officeAddress}>
        <textarea {...controlProps("officeAddress", fe.officeAddress)} rows={2} defaultValue={values.officeAddress} required />
      </Field>
      <div className="flex flex-wrap items-center gap-4" aria-live="polite">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Save settings"}
        </button>
        {!pending && state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
        {!pending && !state.error && state.message && <p className="text-sm text-subtle">{state.message}</p>}
      </div>
    </form>
  );
}
