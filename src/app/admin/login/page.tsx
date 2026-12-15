import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "@/components/admin/login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-16">
      <Link href="/" className="font-display text-2xl">
        Aurelia Estates
      </Link>
      <h1 className="mt-10 font-display text-4xl">Sign in</h1>
      <p className="mt-2 mb-8 text-subtle">Admin access for listings and enquiries.</p>
      <LoginForm />
    </main>
  );
}
