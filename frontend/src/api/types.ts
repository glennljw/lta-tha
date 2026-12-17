// Shapes returned by the backend API (see DESIGN.md "API").

export const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
export type Status = (typeof STATUSES)[number];

export const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type Severity = (typeof SEVERITIES)[number];

export interface PersonRef {
  id: string;
  name: string;
}

export interface Fault {
  id: string;
  assetId: string;
  assetType: string;
  assetDescription: string;
  stationCode: string;
  stationName: string;
  severity: Severity;
  status: Status;
  description: string;
  closeReason: string | null;
  reportedBy: PersonRef;
  assignedTo: PersonRef | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface HistoryEntry {
  version: number;
  fromStatus: Status | null;
  toStatus: Status;
  actor: PersonRef;
  note: string;
  at: string;
}

export interface AllowedTransition {
  to: Status;
  requiresReason: boolean;
}

export interface FaultDetail {
  fault: Fault;
  history: HistoryEntry[];
  allowedTransitions: AllowedTransition[];
}

export interface FaultPage {
  items: Fault[];
  page: number;
  pageSize: number;
  total: number;
}

export interface Station {
  code: string;
  name: string;
}

export interface Asset {
  id: string;
  type: string;
  stationCode: string;
  description: string;
}

export interface Me {
  id: string;
  name: string;
  role: 'REPORTER' | 'ENGINEER';
}
