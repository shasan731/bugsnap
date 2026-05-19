import type { Screenshot } from "../../shared/types";
import { formatDateTime } from "../../shared/date";

type ScreenshotsGalleryProps = {
  screenshots: Screenshot[];
  activeIndex: number;
  onSelect: (index: number) => void;
  onRemove: (id: string) => void;
  onAnnotate: (id: string) => void;
  onUpdateLabel: (id: string, label: string) => void;
};

export function ScreenshotsGallery({
  screenshots,
  activeIndex,
  onSelect,
  onRemove,
  onAnnotate,
  onUpdateLabel
}: ScreenshotsGalleryProps) {
  if (screenshots.length === 0) {
    return null;
  }

  return (
    <section className="panel" aria-labelledby="screenshots-gallery-heading">
      <div className="panel-heading">
        <h2 id="screenshots-gallery-heading">Screenshots ({screenshots.length})</h2>
      </div>

      <ul className="screenshots-gallery">
        {screenshots.map((screenshot, index) => {
          const isActive = index === activeIndex;
          return (
            <li
              key={screenshot.id}
              className={isActive ? "screenshots-gallery-item is-active" : "screenshots-gallery-item"}
            >
              <button
                type="button"
                className="screenshots-gallery-thumb"
                onClick={() => onSelect(index)}
                aria-pressed={isActive}
              >
                <img src={screenshot.dataUrl} alt={`Screenshot ${index + 1}: ${screenshot.label}`} />
              </button>
              <input
                className="screenshots-gallery-label"
                type="text"
                value={screenshot.label}
                onChange={(event) => onUpdateLabel(screenshot.id, event.currentTarget.value)}
                placeholder="Label"
              />
              <span className="muted">{formatDateTime(screenshot.createdAt)}</span>
              <div className="button-row">
                <button
                  type="button"
                  className="button button--subtle"
                  onClick={() => onAnnotate(screenshot.id)}
                >
                  Annotate
                </button>
                <button
                  type="button"
                  className="button button--danger"
                  onClick={() => onRemove(screenshot.id)}
                >
                  Remove
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
