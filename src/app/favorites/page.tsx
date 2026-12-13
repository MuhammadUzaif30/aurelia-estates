import type { Metadata } from "next";
import { FavoritesList } from "./favorites-list";

export const metadata: Metadata = {
  title: "Saved homes",
  robots: { index: false },
};

export default function FavoritesPage() {
  return (
    <main className="mx-auto w-full max-w-7xl px-6 pt-36 md:px-10">
      <p className="eyebrow">— Your shortlist</p>
      <h1 className="mt-4 text-display-lg leading-none">Saved homes</h1>
      <p className="mt-6 max-w-lg text-stone">Saved on this device only — no account needed.</p>
      <FavoritesList />
    </main>
  );
}
