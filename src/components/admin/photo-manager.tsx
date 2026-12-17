"use client";

import { useRef, useState, useTransition } from "react";
import { MediaImage } from "@/components/media-image";
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, rectSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ArrowDown, ArrowUp, GripVertical, Trash2 } from "lucide-react";
import { deleteImage, reorderImages, updateImageAlt } from "@/app/admin/actions/media";
import { controlClass, fileButton } from "@/components/admin/fields";
import { uploadFile } from "@/components/admin/upload-client";
import { PHOTO_MAX_EDGE, UPLOAD_RULES } from "@/lib/upload-policy";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";

export type ManagedPhoto = { id: string; url: string; alt: string };
type Job = { name: string; progress: number; error?: string; done?: boolean };

export function PhotoManager({ propertyId, photos }: { propertyId: string; photos: ManagedPhoto[] }) {
  // Local order for instant drag feedback; resynced whenever the server sends new photos
  const [items, setItems] = useState(photos);
  const [synced, setSynced] = useState(photos);
  if (synced !== photos) {
    setSynced(photos);
    setItems(photos);
  }

  const [jobs, setJobs] = useState<Job[]>([]);
  const [error, setError] = useState<string>();
  const [dragOver, setDragOver] = useState(false);
  const [pending, startTransition] = useTransition();
  const inputRef = useRef<HTMLInputElement>(null);
  // A file chosen before hydration would be silently dropped (no change handler yet)
  const hydrated = useHydrated();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function saveOrder(next: ManagedPhoto[]) {
    const previous = items;
    setItems(next);
    setError(undefined);
    startTransition(async () => {
      const res = await reorderImages(propertyId, next.map((p) => p.id));
      if (!res.ok) {
        setItems(previous);
        setError(res.error);
      }
    });
  }

  function onDragEnd(e: DragEndEvent) {
    if (!e.over || e.active.id === e.over.id) return;
    const from = items.findIndex((p) => p.id === e.active.id);
    const to = items.findIndex((p) => p.id === e.over!.id);
    saveOrder(arrayMove(items, from, to));
  }

  async function upload(files: FileList | File[]) {
    const list = Array.from(files);
    if (!list.length) return;
    setError(undefined);
    setJobs(list.map((f) => ({ name: f.name, progress: 0 })));
    // One at a time keeps positions in the order chosen
    for (const [i, file] of list.entries()) {
      const update = (patch: Partial<Job>) => setJobs((js) => js.map((j, k) => (k === i ? { ...j, ...patch } : j)));
      const res = await uploadFile(file, { kind: "photo", propertyId }, (progress) => update({ progress }));
      update(res.ok ? { progress: 1, done: true } : { error: res.error });
    }
    setJobs((js) => js.filter((j) => j.error));
    if (inputRef.current) inputRef.current.value = "";
  }

  const maxMb = UPLOAD_RULES.photo.maxBytes / 1024 / 1024;

  return (
    <div className="space-y-5 sm:col-span-2">
      <div
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes("Files")) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          if (!e.dataTransfer.files.length) return;
          e.preventDefault();
          setDragOver(false);
          void upload(e.dataTransfer.files);
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-2 border border-dashed px-6 py-8 text-center transition-colors",
          dragOver ? "border-brand bg-brand/5" : "border-input",
        )}
      >
        <p>Drop photos here, or</p>
        <label className={fileButton}>
          Choose photos
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={UPLOAD_RULES.photo.mimes.join(",")}
            className="sr-only"
            aria-label="Add photos"
            disabled={!hydrated}
            onChange={(e) => e.target.files && void upload(e.target.files)}
          />
        </label>
        <p className="text-sm text-subtle">
          JPEG, PNG or WebP, at least {UPLOAD_RULES.photo.minWidth} px wide, up to {maxMb} MB each. Large photos are scaled
          down to {PHOTO_MAX_EDGE} px, and location data is removed.
        </p>
      </div>

      {jobs.length > 0 && (
        <ul className="space-y-1.5 text-sm" aria-live="polite">
          {jobs.map((j, i) => (
            <li key={i} className="space-y-1">
              <div className="flex items-center justify-between gap-4">
                <span className="truncate">{j.name}</span>
                {j.error ? (
                  <span className="text-destructive">{j.error}</span>
                ) : (
                  <span className="text-subtle tabular-nums">
                    {/* After the transfer the server checks, resizes and stores the photo */}
                    {j.done ? "Done" : j.progress >= 1 ? "Processing…" : `${Math.round(j.progress * 100)}%`}
                  </span>
                )}
              </div>
              {!j.error && !j.done && (
                <div
                  role="progressbar"
                  aria-label={`Uploading ${j.name}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(j.progress * 100)}
                  className="h-0.5 bg-contrast/10"
                >
                  <div className="h-full bg-brand transition-[width]" style={{ width: `${Math.round(j.progress * 100)}%` }} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      {items.length === 0 ? (
        <p className="text-sm text-subtle">No photos yet. The first photo becomes the cover.</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={items.map((p) => p.id)} strategy={rectSortingStrategy}>
            <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-label="Photos, in display order" aria-busy={pending}>
              {items.map((p, i) => (
                <SortablePhoto
                  key={p.id}
                  photo={p}
                  index={i}
                  count={items.length}
                  onMove={(to) => saveOrder(arrayMove(items, i, to))}
                  onError={setError}
                />
              ))}
            </ol>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}

function SortablePhoto({
  photo,
  index,
  count,
  onMove,
  onError,
}: {
  photo: ManagedPhoto;
  index: number;
  count: number;
  onMove: (to: number) => void;
  onError: (msg: string) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id: photo.id });
  const [alt, setAlt] = useState(photo.alt);
  const [busy, startTransition] = useTransition();
  const n = index + 1;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("border border-contrast/10 bg-surface", isDragging && "relative z-10 shadow-lg")}
      data-testid="photo-tile"
      aria-busy={busy}
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-contrast/5">
        <MediaImage src={photo.url} alt={photo.alt} fill sizes="(min-width: 1024px) 300px, (min-width: 640px) 45vw, 90vw" className="object-cover" />
        {index === 0 && (
          // Sits on a photo, so it takes the dark palette in both themes
          <span className="on-dark absolute top-2 left-2 rounded-full bg-canvas/85 px-2.5 py-0.5 text-xs font-medium text-contrast">
            Cover
          </span>
        )}
      </div>
      <div className="space-y-2 p-3">
        <label className="sr-only" htmlFor={`alt-${photo.id}`}>
          Description of photo {n}
        </label>
        <input
          id={`alt-${photo.id}`}
          className={cn(controlClass, "py-1.5 text-sm")}
          value={alt}
          maxLength={200}
          onChange={(e) => setAlt(e.target.value)}
          onBlur={() => {
            if (alt.trim() === photo.alt) return;
            startTransition(async () => {
              const res = await updateImageAlt(photo.id, alt);
              if (!res.ok) {
                setAlt(photo.alt);
                onError(res.error);
              }
            });
          }}
        />
        <div className="flex items-center gap-1 text-subtle">
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={`Drag photo ${n} to reorder`}
            className="cursor-grab touch-none p-1.5 hover:text-contrast active:cursor-grabbing"
          >
            <GripVertical className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => onMove(index - 1)}
            disabled={index === 0}
            aria-label={`Move photo ${n} earlier`}
            className="p-1.5 hover:text-contrast disabled:opacity-30"
          >
            <ArrowUp className="size-4" />
          </button>
          <button
            type="button"
            onClick={() => onMove(index + 1)}
            disabled={index === count - 1}
            aria-label={`Move photo ${n} later`}
            className="p-1.5 hover:text-contrast disabled:opacity-30"
          >
            <ArrowDown className="size-4" />
          </button>
          {index > 0 && (
            <button type="button" onClick={() => onMove(0)} aria-label={`Make photo ${n} the cover`} className="px-1.5 py-1 text-xs hover:text-contrast">
              Make cover
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              if (!confirm("Delete this photo? This can't be undone.")) return;
              startTransition(async () => {
                const res = await deleteImage(photo.id);
                if (!res.ok) onError(res.error);
              });
            }}
            aria-label={`Delete photo ${n}`}
            className="ml-auto p-1.5 text-destructive hover:bg-destructive/10 disabled:opacity-50"
          >
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>
    </li>
  );
}
