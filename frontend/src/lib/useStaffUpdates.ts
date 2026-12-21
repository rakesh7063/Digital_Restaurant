import { toast } from 'sonner';
import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactNode,
  type RefObject,
} from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { io, type Socket } from 'socket.io-client';
import { session, cache } from './api';

const Channel = createContext<Socket | null>(null);
export function StaffChannel({
  enabled,
  children,
}: {
  enabled: boolean;
  children: ReactNode;
}) {
  const [socket] = useState(() =>
    enabled
      ? io('/updates', {
          autoConnect: false,
          auth: (done) => done(session.staffAuth()),
        })
      : null,
  );
  useEffect(() => {
    if (!socket) return;
    const complaint = () => {
      toast.warning('New low rating. Review the complaint in Owner overview.');
      void cache.invalidateQueries({
        predicate: (q) => q.queryKey.includes('experience'),
      });
    };
    socket.on('complaint', complaint);
    const unsubscribe = session.onCredentials(() => {
      socket.disconnect();
      if (session.active()) socket.connect();
    });
    const disconnect = () => {
      socket.off('complaint', complaint);
      unsubscribe();
      socket.disconnect();
    };
    socket.connect();
    window.addEventListener('pagehide', disconnect);
    return () => {
      window.removeEventListener('pagehide', disconnect);
      disconnect();
    };
  }, [socket]);
  return createElement(Channel.Provider, { value: socket }, children);
}

export function useStaffUpdates(
  tenant: string,
  user: string,
  resource: string,
  locked?: RefObject<boolean>,
) {
  const client = useQueryClient();
  const socket = useContext(Channel);
  const [live, setLive] = useState(!!socket?.connected);
  useEffect(() => {
    if (!socket) return;
    const refresh = () => {
      setLive(socket.connected);
      if (!locked?.current && session.active())
        void client.invalidateQueries({ queryKey: [tenant, user, resource] });
    };
    socket.on('connect', refresh);
    socket.on('disconnect', refresh);
    socket.on('changed', refresh);
    return () => {
      socket.off('connect', refresh);
      socket.off('disconnect', refresh);
      socket.off('changed', refresh);
    };
  }, [socket, client, tenant, user, resource, locked]);
  return live;
}
