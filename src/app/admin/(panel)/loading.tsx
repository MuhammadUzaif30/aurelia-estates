export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-live="polite">
      <div className="h-10 w-48 animate-pulse bg-contrast/8" />
      <div className="h-64 w-full animate-pulse bg-contrast/5" />
    </div>
  );
}
