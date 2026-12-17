import { cn } from "@/lib/utils";

// Plain native controls styled with the role tokens. The admin favours reliability
// (native selects, visible labels, inline errors) over the site's motion.

export const controlClass =
  "w-full border border-input bg-canvas px-3 py-2.5 text-contrast transition-colors outline-none placeholder:text-subtle focus:border-brand aria-invalid:border-destructive disabled:opacity-60";

/** What a field is needed for, shown as words beside its label (never colour alone). */
export type Need = "required" | "publish";
export const NEED_TEXT: Record<Need, string> = { required: "Required", publish: "Needed to publish" };

export function NeedNote({ need }: { need?: Need }) {
  if (!need) return null;
  // The space keeps the accessible name readable ("Title Required", not "TitleRequired")
  return (
    <>
      {" "}
      <span className="ml-1 font-sans text-xs font-normal tracking-normal text-subtle">{NEED_TEXT[need]}</span>
    </>
  );
}

export function Field({
  label,
  name,
  error,
  hint,
  need,
  className,
  children,
}: {
  label: string;
  name: string;
  error?: string;
  hint?: string;
  /** "required" to save at all; "publish" to go live (drafts may leave it empty) */
  need?: Need;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={name} className="field-label">
        {label}
        <NeedNote need={need} />
      </label>
      {children}
      {hint && !error && <p className="text-sm text-subtle">{hint}</p>}
      {error && (
        <p id={`${name}-err`} className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/** Props that wire a control to its Field label and error. */
export function controlProps(name: string, error?: string) {
  return {
    id: name,
    name,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${name}-err` : undefined,
    className: controlClass,
  } as const;
}

export function Fieldset({ legend, children, className }: { legend: string; children: React.ReactNode; className?: string }) {
  return (
    <fieldset className={cn("border-t border-contrast/10 pt-6", className)}>
      <legend className="float-left mb-5 w-full font-display text-2xl">{legend}</legend>
      <div className="clear-left grid gap-5 sm:grid-cols-2">{children}</div>
    </fieldset>
  );
}

export function Badge({ tone, children }: { tone: "brand" | "muted" | "alert"; children: React.ReactNode }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium whitespace-nowrap",
        tone === "brand" && "bg-brand/15 text-brand",
        tone === "muted" && "bg-contrast/8 text-subtle",
        tone === "alert" && "bg-destructive/12 text-destructive",
      )}
    >
      {children}
    </span>
  );
}

export const primaryButton =
  "inline-flex items-center justify-center gap-2 bg-brand px-5 py-2.5 text-sm font-medium text-canvas transition-colors hover:bg-contrast disabled:opacity-60";
export const secondaryButton =
  "inline-flex items-center justify-center gap-2 border border-input px-5 py-2.5 text-sm font-medium text-contrast transition-colors hover:border-contrast disabled:opacity-60";
/** A label styled as a secondary button around a visually hidden file input. */
export const fileButton = `${secondaryButton} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand has-disabled:cursor-default has-disabled:opacity-60`;
export const dangerButton =
  "inline-flex items-center justify-center gap-2 px-3 py-2.5 text-sm font-medium text-destructive transition-colors hover:bg-destructive/10 disabled:opacity-60";
