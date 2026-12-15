"use client";

import { useActionState } from "react";
import { ArrowRight, Check, Loader2 } from "lucide-react";
import { motion, MotionConfig } from "motion/react";
import { submitEnquiry, type EnquiryState } from "@/app/actions/enquiry";
import { useHydrated } from "@/lib/use-hydrated";
import { cn } from "@/lib/utils";

const initial: EnquiryState = { status: "idle" };

function Field({
  name,
  label,
  error,
  textarea,
  ...props
}: {
  name: string;
  label: string;
  error?: string;
  textarea?: boolean;
} & React.InputHTMLAttributes<HTMLInputElement> &
  React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = `enquiry-${name}`;
  const cls = cn(
    "block w-full border-b bg-transparent py-3 text-base outline-none transition-colors placeholder:text-subtle/50",
    error ? "border-destructive" : "border-input",
  );
  const control = { id, name, "aria-invalid": !!error, "aria-describedby": error ? `${id}-err` : undefined };
  // Focus: the label warms to the brand colour and lifts a touch, and a brand
  // underline draws in from the left over the resting hairline.
  return (
    <div className="group">
      <label
        htmlFor={id}
        className="field-label transition-[color,translate] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] group-focus-within:-translate-y-0.5 group-focus-within:text-brand motion-reduce:transition-none"
      >
        {label}
      </label>
      <div className="relative">
        {textarea ? (
          <textarea rows={4} className={cn(cls, "resize-none")} {...control} {...props} />
        ) : (
          <input className={cls} {...control} {...props} />
        )}
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute inset-x-0 -bottom-px h-[2px] origin-left scale-x-0 transition-transform duration-700 ease-[cubic-bezier(0.16,1,0.3,1)] group-focus-within:scale-x-100 motion-reduce:transition-none",
            error ? "bg-destructive" : "bg-brand",
          )}
        />
      </div>
      {error && (
        <p id={`${id}-err`} className="mt-1.5 text-xs text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

export function EnquiryForm({
  propertyId,
  propertyTitle,
  className,
}: {
  propertyId?: string;
  propertyTitle?: string;
  className?: string;
}) {
  const [state, action, pending] = useActionState(submitEnquiry, initial);
  // Marks the form once React has hydrated (tests wait for it before submitting)
  const hydrated = useHydrated();
  const errors = state.status === "error" ? state.fieldErrors : undefined;

  if (state.status === "success") {
    return (
      <div className={cn("flex flex-col items-start gap-4 py-10", className)} role="status">
        <MotionConfig reducedMotion="user">
          {/* Same layoutId as the submit button: the pill morphs into this circle */}
          <motion.span
            layoutId={`enquiry-cta-${propertyId ?? "general"}`}
            transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
            style={{ borderRadius: 999 }}
            className="grid size-14 place-items-center bg-brand text-canvas"
          >
            <motion.span initial={{ scale: 0, rotate: -45 }} animate={{ scale: 1, rotate: 0 }} transition={{ delay: 0.5, type: "spring", stiffness: 260, damping: 16 }}>
              <Check className="size-6" />
            </motion.span>
          </motion.span>
        </MotionConfig>
        <p className="font-display text-4xl animate-in fade-in slide-in-from-bottom-2 fill-mode-both delay-500 duration-700">
          Thank you, {state.name}.
        </p>
        <p className="text-subtle animate-in fade-in fill-mode-both delay-700 duration-1000">
          Your enquiry is with our team. An advisor will call you shortly — usually within the hour.
        </p>
      </div>
    );
  }

  return (
    <form action={action} className={cn("space-y-6", className)} noValidate data-hydrated={hydrated || undefined}>
      {propertyId && <input type="hidden" name="propertyId" value={propertyId} />}
      {/* Honeypot */}
      <div aria-hidden className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>
          Company <input name="company" tabIndex={-1} autoComplete="off" />
        </label>
      </div>

      <Field name="name" label="Full name" autoComplete="name" required error={errors?.name} />
      <div className="grid gap-6 sm:grid-cols-2">
        <Field name="email" label="Email" type="email" autoComplete="email" required error={errors?.email} />
        <Field name="phone" label="Phone" type="tel" autoComplete="tel" required error={errors?.phone} />
      </div>
      <Field
        name="message"
        label="Message"
        textarea
        required
        defaultValue={propertyTitle ? `I'd like to know more about ${propertyTitle} and arrange a viewing.` : ""}
        error={errors?.message}
      />

      {state.status === "error" && !errors && (
        <p className="text-sm text-destructive" role="alert">
          {state.message}
        </p>
      )}

      {/* layoutId only once sending: with it from the start, Motion animates the
          button whenever its position shifts (e.g. as the page settles on load). */}
      <motion.button
        layoutId={pending ? `enquiry-cta-${propertyId ?? "general"}` : undefined}
        style={{ borderRadius: 999 }}
        type="submit"
        disabled={pending}
        className="group flex w-full items-center justify-between bg-brand px-7 py-4 text-canvas transition-colors hover:bg-contrast disabled:opacity-70"
      >
        <span className="font-medium">{pending ? "Sending…" : "Send enquiry"}</span>
        {pending ? (
          <Loader2 className="size-5 animate-spin" />
        ) : (
          <ArrowRight className="size-5 transition-transform duration-300 group-hover:translate-x-1" />
        )}
      </motion.button>
      <p className="text-xs text-subtle">No account needed. We only use your details to respond to this enquiry.</p>
    </form>
  );
}
