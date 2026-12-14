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
        "rounded-full px-3 py-1 tabular-nums text-[0.65rem] tracking-[0.18em] uppercase backdrop-blur",
        closed ? "bg-brand text-canvas" : status === "UNDER_OFFER" ? "bg-contrast/90 text-canvas" : "bg-canvas/60 text-contrast",
        className,
      )}
    >
      {label}
    </span>
  );
}
