import { useQueryClient } from '@tanstack/react-query';
import { createContext, useContext, useState, type ReactNode } from 'react';
import { getStoredUserId, storeUserId } from '../api/client';

// The four seeded users (stub auth). The backend is the source of truth for roles.
export const SEED_USERS = [
  { id: 'u-rep-01', name: 'Aisha', label: 'Aisha (reporter, River Point)' },
  { id: 'u-rep-02', name: 'Daniel', label: 'Daniel (reporter, Tech Hub)' },
  { id: 'u-eng-01', name: 'Priya', label: 'Priya (engineer)' },
  { id: 'u-eng-02', name: 'Marcus', label: 'Marcus (engineer)' },
] as const;

interface UserContextValue {
  userId: string;
  switchUser: (id: string) => void;
}

const UserContext = createContext<UserContextValue | null>(null);

export function UserProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [userId, setUserId] = useState(getStoredUserId);

  const switchUser = (id: string) => {
    storeUserId(id);
    // One user's cached data must never show for another.
    queryClient.clear();
    setUserId(id);
  };

  return <UserContext value={{ userId, switchUser }}>{children}</UserContext>;
}

export function useCurrentUser(): UserContextValue {
  const ctx = useContext(UserContext);
  if (!ctx) throw new Error('useCurrentUser must be used inside <UserProvider>');
  return ctx;
}
