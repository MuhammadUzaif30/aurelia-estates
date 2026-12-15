/** Placeholder while an admin page's data loads (also used by the panel's loading.tsx). */
export function PanelSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="h-10 w-48 animate-pulse bg-contrast/8" />
      <div className="h-64 w-full animate-pulse bg-contrast/5" />
    </div>
  );
}
