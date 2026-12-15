"use client";

import { useActionState, useTransition } from "react";
import { saveAgent, type AgentFormState } from "@/app/admin/actions/agents";
import { controlProps, Field, primaryButton } from "@/components/admin/fields";

export type AgentFormValues = {
  id?: string;
  name: string;
  slug: string;
  title: string;
  bio: string;
  email: string;
  phone: string;
  position: string;
};

const EMPTY: AgentFormValues = { name: "", slug: "", title: "", bio: "", email: "", phone: "", position: "0" };

export function AgentForm({ values = EMPTY }: { values?: AgentFormValues }) {
  const [state, action] = useActionState<AgentFormState, FormData>(saveAgent, {});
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
      {values.id && <input type="hidden" name="id" value={values.id} />}
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name" name="name" error={fe.name}>
          <input {...controlProps("name", fe.name)} defaultValue={values.name} autoComplete="off" required />
        </Field>
        <Field label="Job title" name="title" error={fe.title}>
          <input {...controlProps("title", fe.title)} defaultValue={values.title} placeholder="Senior Advisor" required />
        </Field>
        <Field label="Email" name="email" error={fe.email}>
          <input {...controlProps("email", fe.email)} type="email" defaultValue={values.email} required />
        </Field>
        <Field label="Phone" name="phone" error={fe.phone} hint="Pakistani number, e.g. +92 300 1234567">
          <input {...controlProps("phone", fe.phone)} type="tel" defaultValue={values.phone} required />
        </Field>
        <Field
          label="URL"
          name="slug"
          error={fe.slug}
          hint={values.id ? "Changing it breaks existing links to this agent." : "Leave blank to make one from the name."}
        >
          <input {...controlProps("slug", fe.slug)} defaultValue={values.slug} placeholder="sara-khan" />
        </Field>
        <Field label="Order" name="position" error={fe.position} hint="Lower numbers come first on the agents page.">
          <input {...controlProps("position", fe.position)} type="number" min={0} max={999} defaultValue={values.position} />
        </Field>
      </div>
      <Field label="Bio" name="bio" error={fe.bio}>
        <textarea {...controlProps("bio", fe.bio)} rows={6} defaultValue={values.bio} required />
      </Field>
      <div className="flex flex-wrap items-center gap-4" aria-live="polite">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : values.id ? "Save changes" : "Create agent"}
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
