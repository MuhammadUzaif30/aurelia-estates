"use client";

import { useFormStatus } from "react-dom";
import { deleteListing } from "@/app/admin/actions/listings";
import { dangerButton } from "@/components/admin/fields";

export function DeleteListingButton({ id, title }: { id: string; title: string }) {
  return (
    <form
      action={deleteListing}
      onSubmit={(e) => {
        if (!confirm(`Delete “${title}” and all its photos? This can't be undone.`)) e.preventDefault();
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
      {pending ? "Deleting…" : "Delete listing"}
    </button>
  );
}
