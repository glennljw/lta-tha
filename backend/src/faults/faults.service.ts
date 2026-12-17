import { Prisma } from '@prisma/client';
import { prisma } from '../db.js';
import type { AuthUser } from '../auth/stubAuth.js';
import {
  allowedTransitions,
  type AllowedTransition,
  type Status,
} from '../domain/lifecycle.js';
import { NotFoundError, ValidationError } from '../errors/AppError.js';
import type { CreateFaultBody, ListFaultsQuery } from './faults.schemas.js';

/** Works with the client or with the `tx` of an interactive transaction. */
export type Db = Prisma.TransactionClient;

const faultInclude = {
  asset: { include: { station: true } },
  reporter: true,
  assignee: true,
} satisfies Prisma.FaultInclude;

type FaultRow = Prisma.FaultGetPayload<{ include: typeof faultInclude }>;

export interface FaultDto {
  id: string;
  assetId: string;
  assetType: string;
  assetDescription: string;
  stationCode: string;
  stationName: string;
  severity: string;
  status: Status;
  description: string;
  closeReason: string | null;
  reportedBy: { id: string; name: string };
  assignedTo: { id: string; name: string } | null;
  createdAt: string;
  updatedAt: string;
  version: number;
}

export interface HistoryDto {
  version: number;
  fromStatus: Status | null;
  toStatus: Status;
  actor: { id: string; name: string };
  note: string;
  at: string;
}

export interface FaultDetail {
  fault: FaultDto;
  history: HistoryDto[];
  allowedTransitions: AllowedTransition[];
}

export interface FaultPage {
  items: FaultDto[];
  page: number;
  pageSize: number;
  total: number;
}

// The status_valid CHECK constraint guarantees these strings are Status values.
const asStatus = (s: string) => s as Status;

export function toFaultDto(f: FaultRow): FaultDto {
  return {
    id: f.id,
    assetId: f.assetId,
    assetType: f.asset.type,
    assetDescription: f.asset.description,
    stationCode: f.stationCode,
    stationName: f.asset.station.name,
    severity: f.severity,
    status: asStatus(f.status),
    description: f.description,
    closeReason: f.closeReason,
    reportedBy: { id: f.reporter.id, name: f.reporter.name },
    assignedTo: f.assignee ? { id: f.assignee.id, name: f.assignee.name } : null,
    createdAt: f.createdAt.toISOString(),
    updatedAt: f.updatedAt.toISOString(),
    version: f.version,
  };
}

/** Reporters only ever see their own faults. Enforced here, never from the query string. */
function visibleTo(user: AuthUser): Prisma.FaultWhereInput {
  return user.role === 'REPORTER' ? { reportedBy: user.id } : {};
}

export async function listFaults(user: AuthUser, query: ListFaultsQuery): Promise<FaultPage> {
  const where: Prisma.FaultWhereInput = {
    ...visibleTo(user),
    ...(query.status && { status: query.status }),
    ...(query.severity && { severity: query.severity }),
    ...(query.station && { stationCode: query.station }),
  };

  const [rows, total] = await prisma.$transaction([
    prisma.fault.findMany({
      where,
      include: faultInclude,
      orderBy: [{ createdAt: 'desc' }, { seq: 'desc' }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
    prisma.fault.count({ where }),
  ]);

  return { items: rows.map(toFaultDto), page: query.page, pageSize: query.pageSize, total };
}

/** A fault that does not exist and one the user may not see are indistinguishable (404). */
export async function loadFaultDetail(db: Db, user: AuthUser, id: string): Promise<FaultDetail> {
  const row = await db.fault.findFirst({
    where: { id, ...visibleTo(user) },
    include: { ...faultInclude, history: { include: { actor: true }, orderBy: { version: 'asc' } } },
  });
  if (!row) throw new NotFoundError('Fault not found');

  const fault = toFaultDto(row);
  return {
    fault,
    history: row.history.map((h) => ({
      version: h.version,
      fromStatus: h.fromStatus === null ? null : asStatus(h.fromStatus),
      toStatus: asStatus(h.toStatus),
      actor: { id: h.actor.id, name: h.actor.name },
      note: h.note,
      at: h.at.toISOString(),
    })),
    allowedTransitions: allowedTransitions(
      { status: fault.status, assignedTo: fault.assignedTo?.id ?? null },
      user,
    ),
  };
}

export function getFault(user: AuthUser, id: string): Promise<FaultDetail> {
  return loadFaultDetail(prisma, user, id);
}

export async function createFault(user: AuthUser, body: CreateFaultBody): Promise<FaultDetail> {
  return prisma.$transaction(async (tx) => {
    const asset = await tx.asset.findUnique({ where: { id: body.assetId } });
    if (!asset) {
      throw new ValidationError([{ path: 'assetId', message: 'Unknown asset' }]);
    }

    const fault = await tx.fault.create({
      data: {
        assetId: asset.id,
        stationCode: asset.stationCode, // copied; the composite FK keeps it consistent
        reportedBy: user.id,
        severity: body.severity,
        description: body.description,
      },
    });

    // Creation is history row 1, so fault.version (1) = number of history rows (1).
    await tx.faultHistory.create({
      data: {
        faultId: fault.id,
        version: 1,
        fromStatus: null,
        toStatus: 'OPEN',
        actorId: user.id,
        at: fault.createdAt,
      },
    });

    return loadFaultDetail(tx, user, fault.id);
  });
}
