import { Badge } from "../../../ui/Ui";

type SourceReference = {
  id: string;
  anchorId?: string;
  number: number;
  title: string;
  url: string;
  excerpt: string;
  label: string;
};

export function SourceReferences({
  eyebrow,
  title = "Nguồn hỗ trợ",
  sources,
  emptyText,
}: {
  eyebrow?: string;
  title?: string;
  sources: SourceReference[];
  emptyText: string;
}) {
  return (
    <section className="sources-section">
      <div className="section-head">
        <div>
          {eyebrow && <span className="eyebrow">{eyebrow}</span>}
          <h2>{title}</h2>
        </div>
        <Badge>{sources.length} nguồn</Badge>
      </div>
      {sources.length ? (
        <div className="source-cards">
          {sources.map((source) => (
            <article key={source.id} id={source.anchorId}>
              <span className="source-number">{source.number}</span>
              <div>
                <a href={source.url} target="_blank" rel="noopener noreferrer">
                  <strong>{source.title}</strong>
                </a>
                <p>{source.excerpt}</p>
                <small>{source.label}</small>
              </div>
            </article>
          ))}
        </div>
      ) : (
        <p className="muted">{emptyText}</p>
      )}
    </section>
  );
}
