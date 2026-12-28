import { useEffect, useState } from 'react';
import { api } from './api';
import type { Client, Enquiry } from '../types';

export interface TargetOption {
  id: string;
  label: string;
}

interface TargetState {
  clients: TargetOption[];
  enquiries: TargetOption[];
  loading: boolean;
}

/** Load the clients and enquiries a user can link a follow-up or communication to. */
export function useLinkTargets(enabled: boolean): TargetState {
  const [state, setState] = useState<TargetState>({ clients: [], enquiries: [], loading: false });

  useEffect(() => {
    if (!enabled) return;
    let active = true;
    setState((prev) => ({ ...prev, loading: true }));
    Promise.all([
      api<Client[]>('/api/clients?pageSize=100&sortBy=name&sortOrder=asc').catch(() => [] as Client[]),
      api<Enquiry[]>('/api/enquiries?pageSize=100&sortOrder=desc').catch(() => [] as Enquiry[]),
    ])
      .then(([clients, enquiries]) => {
        if (!active) return;
        setState({
          clients: clients.map((c) => ({ id: c.id, label: c.companyName })),
          enquiries: enquiries.map((e) => ({ id: e.id, label: `${e.title} · ${e.companyName}` })),
          loading: false,
        });
      })
      .catch(() => {
        if (active) setState((prev) => ({ ...prev, loading: false }));
      });
    return () => {
      active = false;
    };
  }, [enabled]);

  return state;
}
