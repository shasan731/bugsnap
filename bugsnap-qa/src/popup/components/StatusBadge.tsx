import type { SaveStatus } from "../../shared/types";

type StatusBadgeProps = {
  status: SaveStatus;
};

const statusLabels: Record<SaveStatus, string> = {
  ready: "Ready",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  saved: "Draft saved",
  error: "Error",
  "copied-md": "Markdown copied",
  "copied-csv": "CSV copied",
  "copied-png": "PNG copied",
  "copied-rich": "Rich content copied"
};

const statusClassName: Record<SaveStatus, string> = {
  ready: "status-badge--ready",
  unsaved: "status-badge--unsaved",
  saving: "status-badge--saving",
  saved: "status-badge--saved",
  error: "status-badge--error",
  "copied-md": "status-badge--copied",
  "copied-csv": "status-badge--copied",
  "copied-png": "status-badge--copied",
  "copied-rich": "status-badge--copied"
};

export function StatusBadge({ status }: StatusBadgeProps) {
  // Only the "important" status transitions announce; transient "saving" and
  // "unsaved" do not — they fire constantly during typing and would spam
  // screen readers if announced.
  const isAnnounced = status === "saved" || status === "error" || status.startsWith("copied-");
  return (
    <span
      className={`status-badge ${statusClassName[status]}`}
      role="status"
      aria-live={isAnnounced ? "polite" : "off"}
    >
      {status === "saving" ? <span className="status-spinner" aria-hidden="true" /> : null}
      {statusLabels[status]}
    </span>
  );
}
