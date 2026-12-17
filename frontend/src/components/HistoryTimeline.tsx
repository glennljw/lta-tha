import { formatSingapore, humanise } from '../api/format';
import type { HistoryEntry } from '../api/types';

export function HistoryTimeline({ history }: { history: HistoryEntry[] }) {
  return (
    <ol className="timeline">
      {history.map((h) => (
        <li key={h.version}>
          <div className="timeline-head">
            <strong>{h.actor.name}</strong>
            <span className="muted">{formatSingapore(h.at)}</span>
          </div>
          <div>
            {h.fromStatus === null
              ? `Reported (${humanise(h.toStatus)})`
              : `${humanise(h.fromStatus)} → ${humanise(h.toStatus)}`}
          </div>
          {h.note && <p className="timeline-note">{h.note}</p>}
        </li>
      ))}
    </ol>
  );
}
