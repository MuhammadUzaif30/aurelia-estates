"use client";

import { useRef, useState, useTransition } from "react";
import { removeTour } from "@/app/admin/actions/media";
import { fileButton } from "@/components/admin/fields";
import { readDimensions, uploadFile } from "@/components/admin/upload-client";
import { isTourRatio, TOUR_MAX, TOUR_STORED_MAX, UPLOAD_RULES } from "@/lib/upload-policy";
import { useHydrated } from "@/lib/use-hydrated";

export function TourManager({ propertyId, tourUrl, publicPath }: { propertyId: string; tourUrl: string | null; publicPath?: string }) {
  const [status, setStatus] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  const hydrated = useHydrated();

  async function onFile(file: File) {
    setError(undefined);
    // Quick feedback before uploading megabytes; the server repeats every check on the stored file
    const dims = await readDimensions(file);
    if (dims && !isTourRatio(dims.width, dims.height)) {
      setError(`A 360° photo must be 2:1 (equirectangular); this one is ${dims.width} × ${dims.height}.`);
      return;
    }
    if (dims && (dims.width > TOUR_MAX.width || dims.height > TOUR_MAX.height)) {
      setError(`A 360° photo can be at most ${TOUR_MAX.width} × ${TOUR_MAX.height}.`);
      return;
    }
    await send(file);
  }

  async function send(file: File) {
    setStatus("Uploading… 0%");
    const res = await uploadFile(file, { kind: "tour", propertyId }, (f) => setStatus(`Uploading… ${Math.round(f * 100)}%`));
    setStatus(undefined);
    if (!res.ok) setError(res.error);
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="space-y-3 sm:col-span-2" data-testid="tour-manager">
      <p className="field-label">360° photo</p>
      {tourUrl ? (
        <div className="flex flex-wrap items-center gap-4 text-sm">
          <span>A panorama is attached.</span>
          <a href={tourUrl} target="_blank" rel="noopener noreferrer" className="text-brand underline-offset-4 hover:underline">
            Preview image
          </a>
          {publicPath && (
            <a href={publicPath} target="_blank" rel="noopener" className="text-brand underline-offset-4 hover:underline">
              View tour on site
            </a>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              // The stored panorama is deleted, so this can't be undone
              if (!window.confirm("Remove the 360° photo? It is deleted and can't be restored.")) return;
              startTransition(async () => {
                const res = await removeTour(propertyId);
                if (!res.ok) setError(res.error);
              });
            }}
            className="text-destructive hover:underline disabled:opacity-50"
          >
            Remove
          </button>
        </div>
      ) : (
        <p className="text-sm text-subtle">None yet.</p>
      )}
      <label className={fileButton}>
        {tourUrl ? "Replace 360° photo" : "Add 360° photo"}
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg"
          className="sr-only"
          aria-label="Upload 360° photo"
          disabled={!hydrated}
          onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])}
        />
      </label>
      <p className="text-sm text-subtle">
        A 360° photo from a 360° camera (such as an Insta360 or Ricoh Theta) or a phone&apos;s photo sphere mode: a JPEG
        exactly twice as wide as it is tall, up to {TOUR_MAX.width} × {TOUR_MAX.height} and {UPLOAD_RULES.tour.maxBytes / 1024 / 1024} MB.
        Larger ones are stored at {TOUR_STORED_MAX.width} × {TOUR_STORED_MAX.height}, and location data is removed.
      </p>
      {status && <p className="text-sm text-subtle" aria-live="polite">{status}</p>}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
