import { cn } from "@/lib/utils";

const LABELS = {
  AVAILABLE: null,
  UNDER_OFFER: "Under offer",
  SOLD: "Sold",
  RENTED: "Rented",
} as const;

export function StatusBadge({
  status,
  purpose,
  className,
}: {
  status: keyof typeof LABELS;
  purpose: "SALE" | "RENT";
  className?: string;
}) {
  const label = LABELS[status] ?? (purpose === "RENT" ? "For rent" : "For sale");
  const closed = status === "SOLD" || status === "RENTED";

  return (
    <span
      className={cn(
        "rounded-full px-3 py-1 font-mono text-[0.65rem] tracking-[0.18em] uppercase backdrop-blur",
        closed ? "bg-gold text-ink" : status === "UNDER_OFFER" ? "bg-bone/90 text-ink" : "bg-ink/60 text-bone",
        className,
      )}
    >
      {label}
    </span>
  );
}
