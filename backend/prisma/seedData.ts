import { z } from 'zod';

// Pure seed planning: no I/O. See DESIGN.md "Seed loading".

const seedSchema = z.object({
  stations: z.array(z.object({ code: z.string(), name: z.string() })),
  assets: z.array(
    z.object({ id: z.string(), type: z.string(), station: z.string(), description: z.string() }),
  ),
  users: z.array(z.object({ id: z.string(), name: z.string(), role: z.string() })),
  faults: z.array(
    z.object({
      id: z.string(),
      assetId: z.string(),
      reportedBy: z.string(),
      severity: z.string(),
      status: z.string(),
      assignedTo: z.string().optional(),
      createdAt: z.string(),
      description: z.string(),
      version: z.number().int(),
      history: z.array(
        z.object({
          at: z.string(),
          by: z.string(),
          from: z.string(),
          to: z.string(),
          note: z.string(),
        }),
      ),
    }),
  ),
});

export interface SeedPlan {
  stations: { code: string; name: string }[];
  assets: { id: string; type: string; stationCode: string; description: string }[];
  users: { id: string; name: string; role: string }[];
  /** Ordered oldest first, so the autoincrement `seq` follows creation time. */
  faults: {
    id: string;
    assetId: string;
    stationCode: string;
    reportedBy: string;
    assignedTo: string | null;
    severity: string;
    status: string;
    description: string;
    createdAt: Date;
    updatedAt: Date;
    version: number;
  }[];
  history: {
    faultId: string;
    version: number;
    fromStatus: string | null;
    toStatus: string;
    actorId: string;
    note: string;
    at: Date;
  }[];
  offsetMs: number;
}

function toMs(iso: string): number {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) throw new Error(`Invalid date in seed: ${iso}`);
  return ms;
}

export function buildSeedPlan(raw: unknown, now: Date): SeedPlan {
  const seed = seedSchema.parse(raw);
  const assetStation = new Map(seed.assets.map((a) => [a.id, a.station]));

  // 1. Shift every date so the newest seeded fault was created one hour ago.
  const newest = Math.max(...seed.faults.map((f) => toMs(f.createdAt)));
  const offsetMs = now.getTime() - 60 * 60 * 1000 - newest;
  const shift = (iso: string) => new Date(toMs(iso) + offsetMs);

  const faults: SeedPlan['faults'] = [];
  const history: SeedPlan['history'] = [];

  const ordered = [...seed.faults].sort((a, b) => toMs(a.createdAt) - toMs(b.createdAt));
  for (const f of ordered) {
    const stationCode = assetStation.get(f.assetId);
    if (!stationCode) throw new Error(`Fault ${f.id} references unknown asset ${f.assetId}`);

    // 2. Fill a missing assignee from the OPEN -> ASSIGNED history entry.
    const assignedTo =
      f.assignedTo ?? f.history.find((h) => h.to === 'ASSIGNED')?.by ?? null;

    // 3. Creation is history row 1; the seed's own entries become versions 2..n.
    const createdAt = shift(f.createdAt);
    const rows: SeedPlan['history'] = [
      {
        faultId: f.id,
        version: 1,
        fromStatus: null,
        toStatus: 'OPEN',
        actorId: f.reportedBy,
        note: '',
        at: createdAt,
      },
      ...f.history.map((h, i) => ({
        faultId: f.id,
        version: i + 2,
        fromStatus: h.from,
        toStatus: h.to,
        actorId: h.by,
        note: h.note,
        at: shift(h.at),
      })),
    ];
    if (rows.length !== f.version) {
      throw new Error(`Fault ${f.id}: ${rows.length} history rows but seed version ${f.version}`);
    }
    history.push(...rows);

    faults.push({
      id: f.id,
      assetId: f.assetId,
      stationCode, // 4. copied from the asset
      reportedBy: f.reportedBy,
      assignedTo,
      severity: f.severity,
      status: f.status,
      description: f.description,
      createdAt,
      updatedAt: rows[rows.length - 1]!.at,
      version: f.version,
    });
  }

  return {
    stations: seed.stations,
    assets: seed.assets.map((a) => ({
      id: a.id,
      type: a.type,
      stationCode: a.station,
      description: a.description,
    })),
    users: seed.users,
    faults,
    history,
    offsetMs,
  };
}
