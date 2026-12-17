import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiFetch } from './client';
import type { Asset, FaultDetail, FaultPage, Me, Severity, Station, Status } from './types';

export interface FaultFilters {
  status?: Status;
  severity?: Severity;
  station?: string;
  page: number;
  pageSize: number;
}

function toQueryString(filters: FaultFilters): string {
  const params = new URLSearchParams();
  if (filters.status) params.set('status', filters.status);
  if (filters.severity) params.set('severity', filters.severity);
  if (filters.station) params.set('station', filters.station);
  params.set('page', String(filters.page));
  params.set('pageSize', String(filters.pageSize));
  return params.toString();
}

// The key contains every filter, so each combination is cached separately.
export function useFaults(filters: FaultFilters) {
  return useQuery({
    queryKey: ['faults', filters],
    queryFn: () => apiFetch<FaultPage>(`/faults?${toQueryString(filters)}`),
    placeholderData: keepPreviousData, // paging does not flash empty
  });
}

export function useFault(id: string) {
  return useQuery({
    queryKey: ['fault', id],
    queryFn: () => apiFetch<FaultDetail>(`/faults/${encodeURIComponent(id)}`),
  });
}

export function useAssets() {
  return useQuery({
    queryKey: ['assets'],
    queryFn: () => apiFetch<Asset[]>('/assets'),
    staleTime: 5 * 60_000,
  });
}

export function useStations() {
  return useQuery({
    queryKey: ['stations'],
    queryFn: () => apiFetch<Station[]>('/stations'),
    staleTime: 5 * 60_000,
  });
}

export function useMe() {
  return useQuery({
    queryKey: ['me'],
    queryFn: () => apiFetch<Me>('/me'),
  });
}
