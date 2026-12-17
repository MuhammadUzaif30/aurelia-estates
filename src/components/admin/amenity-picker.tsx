"use client";

import { useState } from "react";
import { controlClass, secondaryButton } from "@/components/admin/fields";
import { addAmenities, amenityChoices, splitAmenities } from "@/lib/amenities";
import { cn } from "@/lib/utils";

/**
 * Amenities as checkboxes: common ones, this listing's own, and (folded away) every one
 * used on other listings, plus "Add your own". Submits the same comma-separated
 * "amenities" field as before, so stored values and the server are unchanged.
 */
export function AmenityPicker({ defaultValue, used, error }: { defaultValue: string; used: string[]; error?: string }) {
  const [selected, setSelected] = useState(() => splitAmenities(defaultValue));
  const [extra, setExtra] = useState<string[]>([]); // added here, shown with the common ones
  const [draft, setDraft] = useState("");
  const { common, more } = amenityChoices([...selected, ...extra], used);
  const isOn = (a: string) => selected.some((s) => s.toLowerCase() === a.toLowerCase());

  function toggle(a: string, on: boolean) {
    setSelected((s) => (on ? addAmenities(s, [a]) : s.filter((x) => x.toLowerCase() !== a.toLowerCase())));
  }
  function addTyped() {
    const items = splitAmenities(draft).map((s) => s.slice(0, 60));
    if (!items.length) return;
    setExtra((e) => addAmenities(e, items));
    setSelected((s) => addAmenities(s, items));
    setDraft("");
  }

  const box = (a: string) => (
    <label key={a} className="flex items-center gap-2.5 text-sm">
      <input type="checkbox" checked={isOn(a)} onChange={(e) => toggle(a, e.target.checked)} className="size-4 accent-[var(--brand)]" />
      {a}
    </label>
  );
  const moreOn = more.filter(isOn).length;

  return (
    <fieldset className="space-y-3 sm:col-span-2" aria-describedby={error ? "amenities-err" : undefined}>
      <legend className="field-label">Amenities</legend>
      <input type="hidden" name="amenities" value={selected.join(", ")} />
      <div className="grid grid-cols-2 gap-x-6 gap-y-2.5 md:grid-cols-3">{common.map(box)}</div>
      {more.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-subtle hover:text-contrast">
            More from other listings ({more.length}
            {moreOn ? `, ${moreOn} chosen` : ""})
          </summary>
          <div className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2.5 md:grid-cols-3">{more.map(box)}</div>
        </details>
      )}
      <div className="flex gap-2">
        <label htmlFor="amenity-new" className="sr-only">
          Add your own amenity
        </label>
        <input
          id="amenity-new"
          className={cn(controlClass, "flex-1")}
          value={draft}
          maxLength={200}
          placeholder="Add your own, e.g. Lawn tennis court"
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Enter adds the amenity instead of submitting the whole form
            if (e.key === "Enter") {
              e.preventDefault();
              addTyped();
            }
          }}
        />
        <button type="button" className={secondaryButton} onClick={addTyped}>
          Add
        </button>
      </div>
      {error ? (
        <p id="amenities-err" className="text-sm text-destructive">
          {error}
        </p>
      ) : (
        <p className="text-sm text-subtle">{selected.length ? `${selected.length} chosen.` : "None chosen."} Up to 30.</p>
      )}
    </fieldset>
  );
}
