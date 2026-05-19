import { formatDateTime } from "../../shared/date";
import type { DraftIndexEntry } from "../../shared/storage";

type DraftsPanelProps = {
  drafts: DraftIndexEntry[];
  activeDraftId: string | null;
  onLoad: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
};

export function DraftsPanel({
  drafts,
  activeDraftId,
  onLoad,
  onDuplicate,
  onDelete
}: DraftsPanelProps) {
  return (
    <section className="panel" aria-labelledby="drafts-heading">
      <div className="panel-heading">
        <h2 id="drafts-heading">Drafts</h2>
      </div>

      {drafts.length === 0 ? (
        <p className="muted">No saved drafts yet. Drafts autosave as you type.</p>
      ) : (
        <ul className="drafts-list">
          {drafts.map((draft) => {
            const isActive = draft.id === activeDraftId;
            return (
              <li key={draft.id} className={isActive ? "drafts-item is-active" : "drafts-item"}>
                <div className="drafts-item-info">
                  <strong>{draft.name || "Untitled draft"}</strong>
                  <span className="muted">
                    {formatDateTime(draft.updatedAt)}
                    {draft.hasScreenshot ? " · 📷" : ""}
                  </span>
                </div>
                <div className="button-row">
                  <button
                    type="button"
                    className="button"
                    onClick={() => onLoad(draft.id)}
                    disabled={isActive}
                  >
                    Load
                  </button>
                  <button type="button" className="button" onClick={() => onDuplicate(draft.id)}>
                    Duplicate
                  </button>
                  <button
                    type="button"
                    className="button button--danger"
                    onClick={() => onDelete(draft.id)}
                  >
                    Delete
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
