"use client";

import { useFormStatus } from "react-dom";
import { deleteAgent } from "@/app/admin/actions/agents";
import { dangerButton } from "@/components/admin/fields";

export function DeleteAgentButton({ id, name, listings }: { id: string; name: string; listings: number }) {
  return (
    <form
      action={deleteAgent}
      onSubmit={(e) => {
        const effect =
          listings > 0
            ? `Their ${listings} ${listings === 1 ? "listing stays live but becomes" : "listings stay live but become"} unassigned.`
            : "They have no listings.";
        if (!confirm(`Delete ${name}? ${effect} Their photo is deleted too. This can't be undone.`)) e.preventDefault();
      }}
    >
      <input type="hidden" name="id" value={id} />
      <Submit />
    </form>
  );
}

function Submit() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={dangerButton}>
      {pending ? "Deleting…" : "Delete agent"}
    </button>
  );
}
