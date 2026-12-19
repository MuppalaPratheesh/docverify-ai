type PlaceholderPageProps = {
  title: string;
  description: string;
};

export function PlaceholderPage({ title, description }: PlaceholderPageProps) {
  return (
    <section className="panel" aria-labelledby="page-heading">
      <p className="panel__eyebrow">Documents</p>
      <h2 id="page-heading">{title}</h2>
      <p>{description}</p>
    </section>
  );
}
