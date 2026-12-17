import { PrismaClient } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { buildSeedPlan } from './seedData.js';

const prisma = new PrismaClient();

async function main() {
  const raw: unknown = JSON.parse(
    readFileSync(new URL('./seed.json', import.meta.url), 'utf8'),
  );
  const plan = buildSeedPlan(raw, new Date());

  await prisma.$transaction(async (tx) => {
    // 6. Idempotent: if stations already exist, skip.
    if ((await tx.station.count()) > 0) {
      console.log('seed: data already present, skipping');
      return;
    }

    await tx.station.createMany({ data: plan.stations });
    await tx.asset.createMany({ data: plan.assets });
    await tx.user.createMany({ data: plan.users });
    // 5. Explicit ids (F-2001...). The fault_no sequence starts at 2013.
    await tx.fault.createMany({ data: plan.faults });
    await tx.faultHistory.createMany({ data: plan.history });

    // Invariant: fault.version = number of history rows.
    const faults = await tx.fault.findMany({
      select: { id: true, version: true, _count: { select: { history: true } } },
    });
    for (const f of faults) {
      if (f._count.history !== f.version) {
        throw new Error(`Fault ${f.id}: version ${f.version} but ${f._count.history} history rows`);
      }
    }

    console.log(
      `seed: inserted ${plan.faults.length} faults, ${plan.history.length} history rows ` +
        `(dates shifted by ${Math.round(plan.offsetMs / 86_400_000)} days)`,
    );
  });
}

main()
  .catch((err: unknown) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
