/** Building blocks shared by the cards on the Settings page. */

export function Row({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-[68px] flex-col gap-3 border-t border-border px-4 py-3.5 first:border-t-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6 sm:px-5">
      {children}
    </div>
  );
}

export function RowLabel({
  htmlFor,
  id,
  title,
  description,
}: {
  htmlFor?: string;
  id?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
}) {
  const Title = htmlFor ? "label" : "span";
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <Title htmlFor={htmlFor} id={id} className="text-sm font-semibold">
        {title}
      </Title>
      {description ? (
        <span className="text-[13px] leading-normal text-muted-foreground">{description}</span>
      ) : null}
    </div>
  );
}

export function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2.5">
      <h2 className="eyebrow">{title}</h2>
      <div className="flex flex-col rounded-2xl glass shadow-lift">{children}</div>
    </section>
  );
}
