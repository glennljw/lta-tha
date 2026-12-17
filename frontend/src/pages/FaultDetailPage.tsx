import { useParams } from 'react-router-dom';

export function FaultDetailPage() {
  const { id } = useParams();
  return <h2>Fault {id}</h2>; // implemented in a later step
}
