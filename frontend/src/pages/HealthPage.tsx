import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

const healthSchema = z.object({ status: z.string() });

async function fetchHealth() {
  const res = await fetch('/api/health');
  if (!res.ok) throw new Error(`Health check failed: HTTP ${res.status}`);
  return healthSchema.parse(await res.json());
}

export function HealthPage() {
  const { data, error, isPending } = useQuery({
    queryKey: ['health'],
    queryFn: fetchHealth,
  });

  return (
    <main>
      <h1>Rail Fault Desk</h1>
      {isPending && <p>Checking backend…</p>}
      {error && <p role="alert">Backend unreachable: {error.message}</p>}
      {data && <p>Backend status: {data.status}</p>}
    </main>
  );
}
