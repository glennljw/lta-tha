import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { formatSingapore, humanise } from '../api/format';
import { useFault } from '../api/queries';
import type { FaultDetail } from '../api/types';
import { ActionPanel } from '../components/ActionPanel';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import { HistoryTimeline } from '../components/HistoryTimeline';

function conflictMessage(current: FaultDetail): string {
  const last = current.history[current.history.length - 1];
  if (!last) return "This fault was changed by someone else. You're now seeing the latest version.";
  return (
    `This fault was changed by ${last.actor.name} to ${humanise(last.toStatus)} ` +
    `at ${formatSingapore(last.at)}. You're now seeing the latest version.`
  );
}

export function FaultDetailPage() {
  const { id = '' } = useParams();
  const query = useFault(id);
  const [banner, setBanner] = useState<string | null>(null);

  if (query.isPending) return <p className="state">Loading fault…</p>;

  if (query.isError) {
    if (query.error instanceof ApiError && query.error.status === 404) {
      return (
        <div className="state">
          <h2>Fault not found</h2>
          <p>
            <Link to="/faults">Back to faults</Link>
          </p>
        </div>
      );
    }
    return (
      <div className="state error" role="alert">
        <p>Could not load the fault: {query.error.message}</p>
        <button onClick={() => void query.refetch()}>Try again</button>
      </div>
    );
  }

  const detail = query.data;
  const { fault } = detail;

  return (
    <section>
      <div className="page-head">
        <h2>
          {fault.id} <StatusBadge status={fault.status} />
        </h2>
        <Link to="/faults">Back to faults</Link>
      </div>

      {banner && (
        <div className="banner" role="status">
          <span>{banner}</span>
          <button className="link" onClick={() => setBanner(null)} aria-label="Dismiss">
            Dismiss
          </button>
        </div>
      )}

      <div className="detail-grid">
        <div className="card">
          <dl>
            <dt>Asset</dt>
            <dd>
              {fault.assetId} · {humanise(fault.assetType)}
              <br />
              <span className="muted">{fault.assetDescription}</span>
            </dd>
            <dt>Station</dt>
            <dd>{fault.stationName}</dd>
            <dt>Severity</dt>
            <dd>
              <SeverityBadge severity={fault.severity} />
            </dd>
            <dt>Reported by</dt>
            <dd>{fault.reportedBy.name}</dd>
            <dt>Assigned to</dt>
            <dd>{fault.assignedTo ? fault.assignedTo.name : <span className="muted">Unassigned</span>}</dd>
            {fault.closeReason && (
              <>
                <dt>Close reason</dt>
                <dd>{fault.closeReason}</dd>
              </>
            )}
            <dt>Created</dt>
            <dd>{formatSingapore(fault.createdAt)} SGT</dd>
          </dl>
          <h3>Description</h3>
          <p className="description">{fault.description}</p>

          {/* No `key` on the version: remounting would drop the 409 callback that shows the banner. */}
          <ActionPanel
            detail={detail}
            onSuccess={() => setBanner(null)}
            onConflict={(current) => setBanner(conflictMessage(current))}
          />
        </div>

        <div className="card">
          <h3>History</h3>
          <HistoryTimeline history={detail.history} />
        </div>
      </div>
    </section>
  );
}
