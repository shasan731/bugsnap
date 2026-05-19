import { useState } from "react";

type ScreenshotCardProps = {
  screenshotDataUrl: string | null;
  originalScreenshotDataUrl: string | null;
  error: string | null;
  onRemove: () => void;
  onDownload: () => void;
  onCopy: () => void;
  onAnnotate: () => void;
  onCrop: () => void;
};

export function ScreenshotCard({
  screenshotDataUrl,
  originalScreenshotDataUrl,
  error,
  onRemove,
  onDownload,
  onCopy,
  onAnnotate,
  onCrop
}: ScreenshotCardProps) {
  const [showOriginal, setShowOriginal] = useState(false);
  const hasScreenshot = Boolean(screenshotDataUrl);
  const isAnnotated =
    !!originalScreenshotDataUrl &&
    !!screenshotDataUrl &&
    originalScreenshotDataUrl !== screenshotDataUrl;

  const visibleSrc = showOriginal && originalScreenshotDataUrl ? originalScreenshotDataUrl : screenshotDataUrl;

  return (
    <section className="panel" aria-labelledby="screenshot-heading">
      <div className="panel-heading">
        <h2 id="screenshot-heading">Screenshot</h2>
        {isAnnotated ? (
          <button
            type="button"
            className="button button--subtle"
            onClick={() => setShowOriginal((current) => !current)}
          >
            {showOriginal ? "Show annotated" : "View original"}
          </button>
        ) : null}
      </div>

      {error ? <p className="operation-error">{error}</p> : null}

      {visibleSrc ? (
        <div className="screenshot-preview">
          <img src={visibleSrc} alt="Captured page screenshot preview" />
        </div>
      ) : (
        <div className="empty-preview">
          <strong>No screenshot captured</strong>
          <span>Click Capture above to grab the visible page, or Area for crop selection.</span>
        </div>
      )}

      <div className="button-row">
        <button
          type="button"
          className="button button--primary"
          onClick={onAnnotate}
          disabled={!hasScreenshot}
        >
          Annotate
        </button>
        <button type="button" className="button" onClick={onCrop} disabled={!hasScreenshot}>
          Crop
        </button>
        <button type="button" className="button" onClick={onDownload} disabled={!hasScreenshot}>
          Download
        </button>
        <button type="button" className="button" onClick={onCopy} disabled={!hasScreenshot}>
          Copy
        </button>
        <button
          type="button"
          className="button button--danger"
          onClick={onRemove}
          disabled={!hasScreenshot}
        >
          Remove
        </button>
      </div>
    </section>
  );
}
