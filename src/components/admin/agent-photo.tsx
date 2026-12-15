"use client";

import { useRef, useState, useTransition } from "react";
import { removeAgentPhoto } from "@/app/admin/actions/agents";
import { secondaryButton } from "@/components/admin/fields";
import { readDimensions, uploadFile } from "@/components/admin/upload-client";
import { AgentPortrait } from "@/components/agent/agent-portrait";
import { UPLOAD_RULES } from "@/lib/upload-policy";
import { useHydrated } from "@/lib/use-hydrated";

export function AgentPhoto({ agentId, name, photoUrl }: { agentId: string; name: string; photoUrl: string | null }) {
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const hydrated = useHydrated();

  async function onFile(file: File) {
    setError(undefined);
    // Quick feedback only; the server checks the stored file itself
    const dims = await readDimensions(file);
    if (dims && dims.width < UPLOAD_RULES.agent.minWidth) {
      setError(`Photos must be at least ${UPLOAD_RULES.agent.minWidth} px wide (this one is ${dims.width} px).`);
      return;
    }
    setStatus("Uploading… 0%");
    const res = await uploadFile(file, { kind: "agent", agentId }, (f) => setStatus(`Uploading… ${Math.round(f * 100)}%`));
    setStatus(undefined);
    if (!res.ok) setError(res.error);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="flex flex-wrap items-start gap-6" data-testid="agent-photo" aria-busy={busy || !!status}>
      <div className="on-dark relative aspect-[3/4] w-36 shrink-0 overflow-hidden bg-surface">
        <AgentPortrait name={name} photoUrl={photoUrl} sizes="144px" monogramClassName="text-5xl" />
      </div>
      <div className="min-w-0 flex-1 space-y-3 text-sm">
        <p className="text-subtle">
          {photoUrl ? "Shown on the agents page and on their listings." : "No photo yet: the site shows their initials."} JPEG, PNG or WebP, at
          least {UPLOAD_RULES.agent.minWidth} px wide, up to {UPLOAD_RULES.agent.maxBytes / 1024 / 1024} MB. A 3:4 portrait crops best.
        </p>
        <div className="flex flex-wrap items-center gap-3">
          <label className={secondaryButton + " cursor-pointer has-disabled:cursor-default has-disabled:opacity-60"}>
            {photoUrl ? "Replace photo" : "Upload photo"}
            <input
              ref={inputRef}
              type="file"
              accept={UPLOAD_RULES.agent.mimes.join(",")}
              aria-label="Upload agent photo"
              className="sr-only"
              disabled={!hydrated || !!status}
              onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])}
            />
          </label>
          {photoUrl && (
            <button
              type="button"
              disabled={busy || !!status}
              className="px-2 py-2.5 text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-60"
              onClick={() => {
                if (!confirm(`Remove ${name}'s photo? It is deleted from storage.`)) return;
                startTransition(async () => {
                  const res = await removeAgentPhoto(agentId);
                  if (!res.ok) setError(res.error);
                });
              }}
            >
              {busy ? "Removing…" : "Remove photo"}
            </button>
          )}
          {status && <span className="text-subtle tabular-nums">{status}</span>}
        </div>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
