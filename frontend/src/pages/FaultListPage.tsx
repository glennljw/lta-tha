import { useNavigate, Link } from 'react-router-dom';
import { formatSingapore, humanise, truncate } from '../api/format';
import { useFaults, useStations } from '../api/queries';
import { SEVERITIES, STATUSES } from '../api/types';
import { SeverityBadge, StatusBadge } from '../components/Badges';
import { useFaultFilters } from './useFaultFilters';

export function FaultListPage() {
  const { filters, setFilter, setPage } = useFaultFilters();
  const faults = useFaults(filters);
  const stations = useStations();
  const navigate = useNavigate();

  const data = faults.data;
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  const hasFilters = Boolean(filters.status || filters.severity || filters.station);

  return (
    <section>
      <div className="page-head">
        <h2>Faults</h2>
        <Link className="button primary" to="/faults/new">
          Report fault
        </Link>
      </div>

      <div className="filters">
        <label>
          Status
          <select value={filters.status ?? ''} onChange={(e) => setFilter('status', e.target.value)}>
            <option value="">All</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {humanise(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Severity
          <select
            value={filters.severity ?? ''}
            onChange={(e) => setFilter('severity', e.target.value)}
          >
            <option value="">All</option>
            {SEVERITIES.map((s) => (
              <option key={s} value={s}>
                {humanise(s)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Station
          <select
            value={filters.station ?? ''}
            onChange={(e) => setFilter('station', e.target.value)}
          >
            <option value="">All</option>
            {stations.data?.map((s) => (
              <option key={s.code} value={s.code}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      </div>

      {faults.isPending && <p className="state">Loading faults…</p>}

      {faults.isError && (
        <div className="state error" role="alert">
          <p>Could not load faults: {faults.error.message}</p>
          <button onClick={() => void faults.refetch()}>Try again</button>
        </div>
      )}

      {data && data.items.length === 0 && (
        <p className="state">
          {hasFilters ? 'No faults match these filters.' : 'No faults yet.'}
          {data.page > 1 && (
            <>
              {' '}
              <button className="link" onClick={() => setPage(1)}>
                Back to page 1
              </button>
            </>
          )}
        </p>
      )}

      {data && data.items.length > 0 && (
        <>
          <table className={faults.isPlaceholderData ? 'faults stale' : 'faults'}>
            <thead>
              <tr>
                <th>ID</th>
                <th>Created (SGT)</th>
                <th>Station</th>
                <th>Asset</th>
                <th>Severity</th>
                <th>Status</th>
                <th>Description</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((f) => (
                <tr key={f.id} onClick={() => navigate(`/faults/${f.id}`)}>
                  <td>
                    <Link to={`/faults/${f.id}`} onClick={(e) => e.stopPropagation()}>
                      {f.id}
                    </Link>
                  </td>
                  <td>{formatSingapore(f.createdAt)}</td>
                  <td>{f.stationName}</td>
                  <td>{f.assetId}</td>
                  <td>
                    <SeverityBadge severity={f.severity} />
                  </td>
                  <td>
                    <StatusBadge status={f.status} />
                  </td>
                  <td>{truncate(f.description)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="pagination">
            <button disabled={data.page <= 1} onClick={() => setPage(data.page - 1)}>
              Previous
            </button>
            <span>
              Page {data.page} of {totalPages} · {data.total} fault{data.total === 1 ? '' : 's'}
            </span>
            <button disabled={data.page >= totalPages} onClick={() => setPage(data.page + 1)}>
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}
