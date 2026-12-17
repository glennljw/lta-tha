import { prisma } from '../db.js';

export function listStations() {
  return prisma.station.findMany({ orderBy: { code: 'asc' } });
}

export async function listAssets() {
  const assets = await prisma.asset.findMany({ orderBy: [{ stationCode: 'asc' }, { id: 'asc' }] });
  return assets.map((a) => ({
    id: a.id,
    type: a.type,
    stationCode: a.stationCode,
    description: a.description,
  }));
}
