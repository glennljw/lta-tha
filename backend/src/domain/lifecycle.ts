// Fault lifecycle rules. Pure: no I/O. The single source of truth is TRANSITIONS.
// Adding a status or changing who may do what means editing that table only.

export const STATUSES = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'RESOLVED', 'CLOSED'] as const;
export type Status = (typeof STATUSES)[number];

export type Role = 'REPORTER' | 'ENGINEER';

export interface Actor {
  id: string;
  role: Role;
}

export interface FaultState {
  status: Status;
  assignedTo: string | null;
}

export type Who = 'ANY_ENGINEER' | 'ASSIGNEE';

export interface TransitionRule {
  from: Status;
  to: Status;
  who: Who;
  requiresReason: boolean;
  /** The actor becomes `assignedTo` (self-assign). */
  assignsActor?: boolean;
  /** The reason is also stored in `faults.closeReason`. */
  storesCloseReason?: boolean;
}

export const TRANSITIONS: readonly TransitionRule[] = [
  { from: 'OPEN', to: 'ASSIGNED', who: 'ANY_ENGINEER', requiresReason: false, assignsActor: true },
  { from: 'OPEN', to: 'CLOSED', who: 'ANY_ENGINEER', requiresReason: true, storesCloseReason: true },
  { from: 'ASSIGNED', to: 'IN_PROGRESS', who: 'ASSIGNEE', requiresReason: false },
  { from: 'IN_PROGRESS', to: 'RESOLVED', who: 'ASSIGNEE', requiresReason: false },
  { from: 'RESOLVED', to: 'CLOSED', who: 'ASSIGNEE', requiresReason: false },
  { from: 'RESOLVED', to: 'IN_PROGRESS', who: 'ASSIGNEE', requiresReason: true },
];

export type DenyCode = 'FORBIDDEN' | 'INVALID_TRANSITION' | 'NOT_ASSIGNEE' | 'REASON_REQUIRED';

export type TransitionCheck = { ok: true; rule: TransitionRule } | { ok: false; code: DenyCode };

export interface AllowedTransition {
  to: Status;
  requiresReason: boolean;
}

export function findRule(from: Status, to: Status): TransitionRule | undefined {
  return TRANSITIONS.find((r) => r.from === from && r.to === to);
}

function mayAct(rule: TransitionRule, fault: FaultState, user: Actor): boolean {
  if (user.role !== 'ENGINEER') return false;
  return rule.who === 'ANY_ENGINEER' || fault.assignedTo === user.id;
}

export function canTransition(
  fault: FaultState,
  to: Status,
  user: Actor,
  reason?: string,
): TransitionCheck {
  if (user.role !== 'ENGINEER') return { ok: false, code: 'FORBIDDEN' };

  const rule = findRule(fault.status, to);
  if (!rule) return { ok: false, code: 'INVALID_TRANSITION' };

  if (!mayAct(rule, fault, user)) return { ok: false, code: 'NOT_ASSIGNEE' };

  if (rule.requiresReason && !reason?.trim()) return { ok: false, code: 'REASON_REQUIRED' };

  return { ok: true, rule };
}

export function allowedTransitions(fault: FaultState, user: Actor): AllowedTransition[] {
  return TRANSITIONS.filter((r) => r.from === fault.status && mayAct(r, fault, user)).map((r) => ({
    to: r.to,
    requiresReason: r.requiresReason,
  }));
}
