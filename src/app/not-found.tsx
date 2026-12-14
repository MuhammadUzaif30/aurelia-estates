import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto flex min-h-[70vh] w-full max-w-7xl flex-col justify-center px-6 pt-36 md:px-10">
      <p className="eyebrow">404</p>
      <h1 className="mt-4 text-display-lg leading-none">
        This address <em className="text-brand">doesn&apos;t exist</em>.
      </h1>
      <p className="mt-6 max-w-md text-subtle">The page may have moved, or the home may no longer be listed.</p>
      <Link href="/properties" className="mt-10 self-start rounded-full bg-brand px-7 py-3.5 text-canvas transition-colors hover:bg-contrast">
        Browse properties
      </Link>
    </main>
  );
}
