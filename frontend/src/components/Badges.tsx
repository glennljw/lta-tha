import { humanise } from '../api/format';
import type { Severity, Status } from '../api/types';

export function SeverityBadge({ severity }: { severity: Severity }) {
  return <span className={`badge sev-${severity.toLowerCase()}`}>{humanise(severity)}</span>;
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`badge status-${status.toLowerCase()}`}>{humanise(status)}</span>;
}
