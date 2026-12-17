"use client";

import { useActionState, useState, useTransition } from "react";
import { retryEnquiryEmail, setPropertyStatus, updateEnquiry, type EnquiryFormState } from "@/app/admin/actions/enquiries";
import { controlProps, Field, primaryButton, secondaryButton } from "@/components/admin/fields";
import { ENQUIRY_STATUS_LABEL, ENQUIRY_STATUSES, type EnquiryStatusValue } from "@/lib/enquiry-schema";

export function EnquiryUpdateForm({
  id,
  status,
  notes,
  agents,
  assignedAgentId,
  listingAgent,
  followUp,
}: {
  id: string;
  status: EnquiryStatusValue;
  notes: string;
  agents: { id: string; name: string }[];
  assignedAgentId: string;
  /** The listing's agent, suggested when nobody is assigned */
  listingAgent?: { id: string; name: string };
  /** A date input value, "" for none */
  followUp: string;
}) {
  const [state, action, pending] = useActionState<EnquiryFormState, FormData>(updateEnquiry, {});
  const fe = state.fieldErrors ?? {};
  return (
    <form action={action} className="mt-6 space-y-4 border-t border-contrast/10 pt-5" noValidate>
      <input type="hidden" name="id" value={id} />
      <Field label="Status" name="status" error={fe.status}>
        <select {...controlProps("status", fe.status)} defaultValue={status}>
          {ENQUIRY_STATUSES.map((s) => (
            <option key={s} value={s}>
              {ENQUIRY_STATUS_LABEL[s]}
            </option>
          ))}
        </select>
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Assigned to"
          name="assignedAgentId"
          error={fe.assignedAgentId}
          hint={!assignedAgentId && listingAgent ? `The listing's agent is ${listingAgent.name}` : undefined}
        >
          <select {...controlProps("assignedAgentId", fe.assignedAgentId)} defaultValue={assignedAgentId}>
            <option value="">Nobody yet</option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Follow up on" name="followUp" error={fe.followUp} hint="Pakistan date. Due ones show on the dashboard">
          <input type="date" {...controlProps("followUp", fe.followUp)} defaultValue={followUp} />
        </Field>
      </div>
      <Field label="Notes" name="notes" error={fe.notes} hint="Only visible to the team">
        <textarea {...controlProps("notes", fe.notes)} defaultValue={notes} rows={4} maxLength={5000} />
      </Field>
      <div className="flex items-center gap-4" aria-live="polite">
        <button type="submit" disabled={pending} className={primaryButton}>
          {pending ? "Saving…" : "Save"}
        </button>
        {!pending && state.message && <p className="text-sm text-subtle">{state.message}</p>}
        {!pending && state.error && (
          <p role="alert" className="text-sm text-destructive">
            {state.error}
          </p>
        )}
      </div>
    </form>
  );
}

/** The question asked before resending a stuck alert, which may already have gone out. */
export const STUCK_RETRY_CONFIRM =
  "This alert may already have been sent: the server stopped before recording the result. Send it again?";

export function RetryEmailButton({ id, stuck = false }: { id: string; stuck?: boolean }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  return (
    <>
      <button
        type="button"
        disabled={pending}
        onClick={() => {
          if (stuck && !confirm(STUCK_RETRY_CONFIRM)) return;
          start(async () => {
            let res = await retryEnquiryEmail(id, stuck);
            // The alert got stuck after this page was rendered: ask now, then retry once
            if (res.needsConfirm && confirm(STUCK_RETRY_CONFIRM)) res = await retryEnquiryEmail(id, true);
            setError(res.ok || res.needsConfirm ? undefined : res.error);
          });
        }}
        className="text-brand underline-offset-4 hover:underline disabled:opacity-50"
      >
        {pending ? "Sending…" : "Retry email"}
      </button>
      {error && (
        <span role="alert" className="text-destructive">
          {error}
        </span>
      )}
    </>
  );
}

const PROPERTY_STATUS_LABEL = { AVAILABLE: "Available", UNDER_OFFER: "Under offer", SOLD: "Sold", RENTED: "Rented" } as const;

export function DealStatus({
  propertyId,
  status,
  purpose,
  publicHref,
}: {
  propertyId: string;
  status: keyof typeof PROPERTY_STATUS_LABEL;
  purpose: "SALE" | "RENT";
  publicHref?: string;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string>();
  const closed = purpose === "SALE" ? "SOLD" : "RENTED";
  const isClosed = status === closed;

  return (
    <div className="mt-6 border-t border-contrast/10 pt-5" data-testid="deal-status">
      <p className="meta-label">
        Listing status: <span className="text-contrast">{PROPERTY_STATUS_LABEL[status]}</span>
        {publicHref && (
          <>
            {" · "}
            <a href={publicHref} target="_blank" rel="noopener" className="underline-offset-4 hover:text-contrast hover:underline">
              View on site
            </a>
          </>
        )}
      </p>
      <div className="mt-3 flex flex-wrap gap-3">
        {!isClosed ? (
          <button
            type="button"
            disabled={pending}
            className={primaryButton}
            onClick={() => {
              if (!confirm(`Mark this listing as ${PROPERTY_STATUS_LABEL[closed].toLowerCase()}? It shows on the public site straight away.`)) return;
              start(async () => {
                const res = await setPropertyStatus(propertyId, closed);
                setError(res.ok ? undefined : res.error);
              });
            }}
          >
            {pending ? "Saving…" : `Mark as ${PROPERTY_STATUS_LABEL[closed].toLowerCase()}`}
          </button>
        ) : (
          <button
            type="button"
            disabled={pending}
            className={secondaryButton}
            onClick={() =>
              start(async () => {
                const res = await setPropertyStatus(propertyId, "AVAILABLE");
                setError(res.ok ? undefined : res.error);
              })
            }
          >
            {pending ? "Saving…" : "Mark as available again"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
