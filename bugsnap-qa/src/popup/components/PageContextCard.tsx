import { formatDateTime } from "../../shared/date";
import type { PageContext } from "../../shared/types";

type PageContextCardProps = {
  context: PageContext | null;
};

export function PageContextCard({ context }: PageContextCardProps) {
  return (
    <section className="panel" aria-labelledby="page-context-heading">
      <div className="panel-heading">
        <h2 id="page-context-heading">Page Context</h2>
      </div>

      {context ? (
        <dl className="context-grid">
          <div>
            <dt>Title</dt>
            <dd title={context.title}>{context.title || "Untitled page"}</dd>
          </div>
          <div>
            <dt>URL</dt>
            <dd className="truncate" title={context.url}>
              {context.url || "Not available"}
            </dd>
          </div>
          <div>
            <dt>Viewport</dt>
            <dd>
              {context.viewportWidth}x{context.viewportHeight} @ {context.devicePixelRatio}x
            </dd>
          </div>
          <div>
            <dt>Timestamp</dt>
            <dd>{formatDateTime(context.capturedAt)}</dd>
          </div>
        </dl>
      ) : (
        <p className="muted">Collecting the active tab context...</p>
      )}
    </section>
  );
}
