import { useRef, useState } from 'react';
import { useStaffUpdates } from '@/lib/useStaffUpdates';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { z } from 'zod';
import { ApiError, session, staff } from '@/lib/api';
import { loadFloor, type Action } from './api';

export function useFloor([tenant, user]: string[]) {
  const client = useQueryClient();

  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState('');
  const locked = useRef(false);
  const live = useStaffUpdates(tenant, user, 'floor', locked);
  const query = useQuery({
    queryKey: [tenant, user, 'floor'],
    queryFn: loadFloor,
    staleTime: 0,
    refetchInterval: live ? 15000 : 6000,
  });
  const act: Action = async (path, body) => {
    if (locked.current) return false;
    if (!navigator.onLine) {
      setIssue('Reconnect before making changes.');
      return false;
    }
    locked.current = true;
    setBusy(true);
    setIssue('');
    try {
      await staff(
        path,
        path.endsWith('/close')
          ? z.undefined()
          : z
              .object({ id: z.string() })
              .or(z.object({ sessionId: z.string() })),
        'POST',
        body,
      );
      return true;
    } catch (e) {
      setIssue(
        e instanceof ApiError && [404, 409].includes(e.status)
          ? 'Details changed. Check the latest table, order and prices before trying again.'
          : e instanceof Error
            ? e.message
            : 'Update failed. Refresh and retry.',
      );
      return false;
    } finally {
      if (session.active())
        await client.invalidateQueries({ queryKey: [tenant, user, 'floor'] });
      locked.current = false;
      setBusy(false);
    }
  };
  return { query, live, busy, issue, setIssue, act };
}
