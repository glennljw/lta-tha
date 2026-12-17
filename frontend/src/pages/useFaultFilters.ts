import { useSearchParams } from 'react-router-dom';
import type { FaultFilters } from '../api/queries';
import { SEVERITIES, STATUSES, type Severity, type Status } from '../api/types';

export const PAGE_SIZE = 20;

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | undefined {
  return allowed.find((a) => a === value);
}

/** The URL search params are the only source of truth for filters and page. */
export function useFaultFilters() {
  const [params, setParams] = useSearchParams();

  const filters: FaultFilters = {
    status: pick<Status>(params.get('status'), STATUSES),
    severity: pick<Severity>(params.get('severity'), SEVERITIES),
    station: params.get('station') || undefined,
    page: Math.max(1, Number.parseInt(params.get('page') ?? '1', 10) || 1),
    pageSize: PAGE_SIZE,
  };

  const setFilter = (key: 'status' | 'severity' | 'station', value: string) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (value) next.set(key, value);
      else next.delete(key);
      next.delete('page'); // changing a filter goes back to page 1
      return next;
    });
  };

  const setPage = (page: number) => {
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (page <= 1) next.delete('page');
      else next.set('page', String(page));
      return next;
    });
  };

  return { filters, setFilter, setPage };
}
