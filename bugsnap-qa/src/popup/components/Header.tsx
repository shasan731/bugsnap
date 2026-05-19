import type { SaveStatus } from "../../shared/types";
import { StatusBadge } from "./StatusBadge";

type HeaderProps = {
  status: SaveStatus;
};

export function Header({ status }: HeaderProps) {
  return (
    <header className="app-header">
      <div>
        <h1>BugSnap QA</h1>
        <p>Fast bug reports for testers</p>
      </div>
      <StatusBadge status={status} />
    </header>
  );
}
