export function PageHeader({ title, intro, actions }: { title: string; intro?: string; actions?: React.ReactNode }) {
  return (
    <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-4xl md:text-5xl">{title}</h1>
        {intro && <p className="mt-2 text-subtle">{intro}</p>}
      </div>
      {actions}
    </header>
  );
}
