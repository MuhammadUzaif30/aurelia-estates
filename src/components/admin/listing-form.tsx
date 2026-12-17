"use client";

import { useActionState, useState, useTransition } from "react";
import { saveListing, type ListingFormState } from "@/app/admin/actions/listings";
import { controlProps, Field, Fieldset, primaryButton, secondaryButton } from "@/components/admin/fields";
import { AmenityPicker } from "@/components/admin/amenity-picker";
import { LocationPicker } from "@/components/admin/location-picker";
import { useUnsavedGuard } from "@/components/admin/use-unsaved-guard";
import { formatArea, formatLand, formatLandSqft, formatPrice, propertyTypeLabel } from "@/lib/format";
import { Check, Circle, TriangleAlert } from "lucide-react";
import { publishChecklist, PROPERTY_TYPES, slugify, STATUS_LABEL, STATUSES_FOR, typeFields, type ListingField } from "@/lib/listing-schema";

export type ListingFormValues = Record<Exclude<ListingField, "featured">, string> & {
  id: string;
  featured: boolean;
  published: boolean;
  imageCount: number;
};

type Options = { agents: { id: string; name: string }[]; areas: string[]; amenities: string[] };

const EMPTY: Omit<ListingFormValues, "id"> = {
  title: "",
  slug: "",
  tagline: "",
  description: "",
  type: "HOUSE",
  purpose: "SALE",
  status: "AVAILABLE",
  featured: false,
  agentId: "",
  pricePkr: "",
  kanal: "",
  marla: "",
  areaSqft: "",
  bedrooms: "",
  bathrooms: "",
  parking: "",
  yearBuilt: "",
  amenities: "",
  address: "",
  area: "",
  city: "Islamabad",
  latitude: "",
  longitude: "",
  videoUrl: "",
  published: false,
  imageCount: 0,
};

export function ListingForm({ options, values }: { options: Options; values?: ListingFormValues }) {
  const v = values ?? { ...EMPTY, id: "" };
  const [state, formAction] = useActionState<ListingFormState, FormData>(saveListing, {});
  const [pending, startTransition] = useTransition();
  const [intent, setIntent] = useState<string>("save");

  // Live previews; the inputs themselves stay uncontrolled
  const [type, setType] = useState(v.type);
  const [purpose, setPurpose] = useState(v.purpose);
  const [status, setStatus] = useState(v.status);
  const [price, setPrice] = useState(v.pricePkr);
  const [land, setLand] = useState({ kanal: v.kanal, marla: v.marla });
  const [area, setArea] = useState(v.areaSqft);
  const [title, setTitle] = useState(v.title);
  const [slug, setSlug] = useState(v.slug);
  const [slugTouched, setSlugTouched] = useState(Boolean(v.slug));

  // Unsaved edits: the save result current at the last edit. A later result that saved
  // makes the form clean; a refused save (validation, or a live listing missing details)
  // keeps the edits unsaved.
  const [editedAt, setEditedAt] = useState<ListingFormState | null>(null);
  const saved = state.message !== undefined && !state.error && !state.fieldErrors;
  const dirty = editedAt !== null && (editedAt === state || !saved);
  useUnsavedGuard(dirty && !pending);

  // What the publish checklist reads; refreshed from the form on every edit
  const [facts, setFacts] = useState(() => checklistFacts(v as unknown as Record<string, string>, v.imageCount));
  const [featured, setFeatured] = useState(v.featured);

  function onEdit(form: HTMLFormElement, target: EventTarget) {
    setEditedAt(state);
    // The map location field reports through LocationPicker's onChange: its hidden inputs
    // haven't updated yet when this event bubbles, so reading them here would be stale
    if ((target as HTMLElement).id === "mapLocation") return;
    const fd = Object.fromEntries(new FormData(form)) as Record<string, string>;
    setFacts((f) => ({ ...checklistFacts(fd, v.imageCount), latitude: f.latitude, longitude: f.longitude }));
  }

  const fe = state.fieldErrors ?? {};
  // Fields the type doesn't use stay mounted but hidden and disabled: not submitted, and
  // switching the type back restores what was typed
  const tf = typeFields(type);
  const off = (shown: boolean) => (shown ? undefined : "hidden");
  const pricePreview = previewPrice(price, purpose);
  const totalMarla = (Number(land.kanal) || 0) * 20 + (Number(land.marla) || 0);

  return (
    <form
      noValidate
      className="space-y-10"
      onInput={(e) => onEdit(e.currentTarget, e.target)}
      onChange={(e) => onEdit(e.currentTarget, e.target)}
      // Submitted via a transition rather than the action prop, so a failed save
      // doesn't reset the fields the admin just typed
      onSubmit={(e) => {
        e.preventDefault();
        const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
        const fd = new FormData(e.currentTarget, submitter);
        setIntent(String(fd.get("intent") ?? "save"));
        startTransition(() => formAction(fd));
      }}
    >
      <input type="hidden" name="id" value={v.id} />

      <Fieldset legend="Basics">
        <Field label="Title" name="title" need="required" error={fe.title} className="sm:col-span-2">
          <input
            {...controlProps("title", fe.title)}
            defaultValue={v.title}
            required
            maxLength={120}
            onChange={(e) => setTitle(e.target.value)}
          />
        </Field>
        <Field
          label="Web address"
          name="slug"
          error={fe.slug}
          hint={
            v.published && v.slug && (slugTouched ? slug : slugify(title)) !== v.slug
              ? `/properties/${(slugTouched ? slug : slugify(title)) || "…"}. Old links to /properties/${v.slug} will redirect here.`
              : `/properties/${(slugTouched ? slug : slugify(title)) || "…"}`
          }
          className="sm:col-span-2"
        >
          <input
            {...controlProps("slug", fe.slug)}
            value={slugTouched ? slug : slugify(title)}
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(e.target.value);
            }}
            maxLength={80}
            spellCheck={false}
          />
        </Field>
        <Field label="Tagline" name="tagline" error={fe.tagline} hint="One line under the title (optional)" className="sm:col-span-2">
          <input {...controlProps("tagline", fe.tagline)} defaultValue={v.tagline} maxLength={160} />
        </Field>
        <Field label="Description" name="description" error={fe.description} className="sm:col-span-2">
          <textarea {...controlProps("description", fe.description)} defaultValue={v.description} rows={7} maxLength={5000} />
        </Field>
        <Field label="Type" name="type" error={fe.type}>
          <select {...controlProps("type", fe.type)} defaultValue={v.type} onChange={(e) => setType(e.target.value)}>
            {PROPERTY_TYPES.map((t) => (
              <option key={t} value={t}>
                {propertyTypeLabel[t]}
              </option>
            ))}
          </select>
        </Field>
        <Field label="For" name="purpose" error={fe.purpose}>
          <select
            {...controlProps("purpose", fe.purpose)}
            defaultValue={v.purpose}
            onChange={(e) => {
              const next = e.target.value as keyof typeof STATUSES_FOR;
              setPurpose(next);
              // Sold ↔ Rented carries over; anything else that no longer fits becomes Available
              setStatus((s) =>
                STATUSES_FOR[next].includes(s as never) ? s : s === "SOLD" || s === "RENTED" ? (next === "RENT" ? "RENTED" : "SOLD") : "AVAILABLE",
              );
            }}
          >
            <option value="SALE">Sale</option>
            <option value="RENT">Rent</option>
          </select>
        </Field>
        <Field label="Status" name="status" error={fe.status}>
          <select {...controlProps("status", fe.status)} value={status} onChange={(e) => setStatus(e.target.value)}>
            {/* A stored status that doesn't fit (older data) stays visible until it's changed */}
            {[...new Set([...(STATUSES_FOR[purpose as keyof typeof STATUSES_FOR] ?? STATUSES_FOR.SALE), status])].map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s as keyof typeof STATUS_LABEL] ?? s}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Agent" name="agentId" error={fe.agentId}>
          <select {...controlProps("agentId", fe.agentId)} defaultValue={v.agentId}>
            <option value="">No agent</option>
            {options.agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </Field>
        <label className="flex items-center gap-3 sm:col-span-2">
          <input
            type="checkbox"
            name="featured"
            defaultChecked={v.featured}
            onChange={(e) => setFeatured(e.target.checked)}
            className="size-4 accent-[var(--brand)]"
          />
          <span className="field-label">Feature on the home page</span>
          {/* Drafts are never public, featured or not */}
          {featured && !v.published && <span className="text-sm text-subtle">Shown there once the listing is live.</span>}
        </label>
      </Fieldset>

      <Fieldset legend="Price and size">
        <Field
          label={purpose === "RENT" ? "Monthly rent (PKR)" : "Price (PKR)"}
          name="pricePkr"
          need="publish"
          error={fe.pricePkr}
          hint={pricePreview ?? "Whole rupees, e.g. 85000000"}
          className="sm:col-span-2"
        >
          <input
            {...controlProps("pricePkr", fe.pricePkr)}
            defaultValue={v.pricePkr}
            inputMode="numeric"
            onChange={(e) => setPrice(e.target.value)}
          />
        </Field>
        <Field label="Plot size: kanal" name="kanal" error={fe.kanal} className={off(tf.land)}>
          <input
            {...controlProps("kanal", fe.kanal)}
            defaultValue={v.kanal}
            inputMode="numeric"
            disabled={!tf.land}
            onChange={(e) => setLand((l) => ({ ...l, kanal: e.target.value }))}
          />
        </Field>
        <Field
          label="Plot size: marla"
          name="marla"
          error={fe.marla}
          hint={totalMarla > 0 ? `${formatLand(totalMarla)} · ${formatLandSqft(totalMarla)}` : "20 marla = 1 kanal"}
          className={off(tf.land)}
        >
          <input
            {...controlProps("marla", fe.marla)}
            defaultValue={v.marla}
            inputMode="numeric"
            disabled={!tf.land}
            onChange={(e) => setLand((l) => ({ ...l, marla: e.target.value }))}
          />
        </Field>
        <Field
          label="Covered area (sq ft)"
          name="areaSqft"
          error={fe.areaSqft}
          hint={Number(area) > 0 ? formatArea(Number(area)) : undefined}
          className={off(tf.coveredArea)}
        >
          <input
            {...controlProps("areaSqft", fe.areaSqft)}
            defaultValue={v.areaSqft}
            inputMode="numeric"
            disabled={!tf.coveredArea}
            onChange={(e) => setArea(e.target.value)}
          />
        </Field>
        <Field label="Year built" name="yearBuilt" error={fe.yearBuilt} className={off(tf.yearBuilt)}>
          <input {...controlProps("yearBuilt", fe.yearBuilt)} defaultValue={v.yearBuilt} inputMode="numeric" disabled={!tf.yearBuilt} />
        </Field>
        <Field label="Bedrooms" name="bedrooms" error={fe.bedrooms} className={off(tf.bedrooms)}>
          <input {...controlProps("bedrooms", fe.bedrooms)} defaultValue={v.bedrooms} inputMode="numeric" disabled={!tf.bedrooms} />
        </Field>
        <Field label={type === "COMMERCIAL" ? "Washrooms" : "Bathrooms"} name="bathrooms" error={fe.bathrooms} className={off(tf.bathrooms)}>
          <input {...controlProps("bathrooms", fe.bathrooms)} defaultValue={v.bathrooms} inputMode="numeric" disabled={!tf.bathrooms} />
        </Field>
        <Field label="Parking spaces" name="parking" error={fe.parking} className={off(tf.parking)}>
          <input {...controlProps("parking", fe.parking)} defaultValue={v.parking} inputMode="numeric" disabled={!tf.parking} />
        </Field>
        <AmenityPicker defaultValue={v.amenities} used={options.amenities} error={fe.amenities} />
      </Fieldset>

      <Fieldset legend="Location">
        <Field label="Street address" name="address" need="publish" error={fe.address} className="sm:col-span-2">
          <input {...controlProps("address", fe.address)} defaultValue={v.address} maxLength={200} />
        </Field>
        <Field label="Sector or society" name="area" need="publish" error={fe.area} hint="e.g. F-6, DHA Phase 2">
          <input {...controlProps("area", fe.area)} defaultValue={v.area} list="area-options" maxLength={80} />
          <datalist id="area-options">
            {options.areas.map((a) => (
              <option key={a} value={a} />
            ))}
          </datalist>
        </Field>
        <Field label="City" name="city" need="required" error={fe.city}>
          <select {...controlProps("city", fe.city)} defaultValue={v.city || "Islamabad"}>
            {/* Any other stored city stays selectable, so editing never changes it */}
            {[...new Set(["Islamabad", "Rawalpindi", ...(v.city ? [v.city] : [])])].map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <LocationPicker
          defaultLatitude={v.latitude}
          defaultLongitude={v.longitude}
          error={fe.latitude ?? fe.longitude}
          onChange={(point) => {
            setEditedAt(state);
            setFacts((f) => ({ ...f, latitude: point?.latitude ?? null, longitude: point?.longitude ?? null }));
          }}
        />
      </Fieldset>

      <Fieldset legend="Media">
        <Field label="Video link" name="videoUrl" error={fe.videoUrl} hint="An https:// link (optional)" className="sm:col-span-2">
          <input {...controlProps("videoUrl", fe.videoUrl)} defaultValue={v.videoUrl} inputMode="url" />
        </Field>
        <p className="text-sm text-subtle sm:col-span-2">
          {v.id
            ? `${v.imageCount} photo${v.imageCount === 1 ? "" : "s"}. Photos and the 360° photo are managed below the form.`
            : "Save the draft first to add photos."}
        </p>
      </Fieldset>

      {!v.published && <PublishChecklist facts={facts} />}

      <div
        data-save-bar
        className="sticky bottom-0 z-10 -mx-5 flex flex-wrap items-center gap-3 border-t border-contrast/10 bg-canvas px-5 py-4 md:mx-0 md:px-0"
        aria-live="polite"
      >
        <button type="submit" name="intent" value="save" disabled={pending} className={secondaryButton}>
          {pending && intent === "save" ? "Saving…" : v.id ? "Save changes" : "Save draft"}
        </button>
        {v.id && !v.published && (
          <button type="submit" name="intent" value="publish" disabled={pending} className={primaryButton}>
            {pending && intent === "publish" ? "Publishing…" : "Save and publish"}
          </button>
        )}
        {v.published && (
          <button type="submit" name="intent" value="unpublish" disabled={pending} className={secondaryButton}>
            {pending && intent === "unpublish" ? "Unpublishing…" : "Unpublish"}
          </button>
        )}
        {!pending && <StatusMessage state={state} />}
      </div>
    </form>
  );
}

function StatusMessage({ state }: { state: ListingFormState }) {
  if (state.error) {
    return (
      <p role="alert" className="text-sm text-destructive">
        {state.error}
      </p>
    );
  }
  if (state.problems?.length) {
    return (
      <div role="alert" className="w-full text-sm">
        <p className="text-destructive">{state.message}</p>
        <ul className="mt-1 list-disc pl-5 text-subtle">
          {state.problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      </div>
    );
  }
  if (state.message) return <p className="text-sm text-subtle">{state.message}</p>;
  return null;
}

function previewPrice(raw: string, purpose: string): string | null {
  const digits = raw.replace(/[,\s]/g, "");
  if (!/^\d{1,13}$/.test(digits) || digits === "0") return null;
  return formatPrice(BigInt(digits) * 100n, "PKR", purpose === "RENT" ? "RENT" : "SALE");
}

/** The checklist's inputs, from saved values or the live form. Photos come from the server. */
function checklistFacts(f: Record<string, string>, imageCount = Number(f.imageCount) || 0) {
  const num = (x: string | undefined) => (x && x.trim() !== "" && Number.isFinite(Number(x)) ? Number(x) : null);
  const digits = (f.pricePkr ?? "").replace(/[^\d]/g, "");
  return {
    imageCount,
    priceCents: digits ? BigInt(digits) * 100n : 0n,
    address: f.address ?? "",
    area: f.area ?? "",
    city: f.city ?? "",
    latitude: num(f.latitude),
    longitude: num(f.longitude),
    agentId: f.agentId || null,
  };
}

function PublishChecklist({ facts }: { facts: ReturnType<typeof checklistFacts> }) {
  const items = publishChecklist(facts);
  const missing = items.filter((i) => i.level === "needed" && !i.ok).length;
  return (
    <section aria-labelledby="checklist-heading" className="border-t border-contrast/10 pt-6">
      <h2 id="checklist-heading" className="font-display text-2xl">
        Before publishing
      </h2>
      <p className="mt-1 text-sm text-subtle" aria-live="polite">
        {missing === 0 ? "Ready to publish." : `${missing} still needed.`}
      </p>
      <ul className="mt-4 grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2" data-testid="publish-checklist">
        {items.map((i) => (
          <li key={i.label} className="flex items-center gap-2">
            {i.ok ? (
              <Check className="size-4 shrink-0 text-brand" aria-hidden />
            ) : i.level === "needed" ? (
              <Circle className="size-4 shrink-0 text-subtle" aria-hidden />
            ) : (
              <TriangleAlert className="size-4 shrink-0 text-subtle" aria-hidden />
            )}
            <span className={i.ok ? "text-subtle" : undefined}>{i.label}</span>
            {/* The state in words, not only the icon */}
            <span className="ml-auto text-xs text-subtle">{i.ok ? "Done" : i.level === "needed" ? "Needed" : "Optional"}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
