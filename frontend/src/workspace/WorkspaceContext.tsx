import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { api, type Organisation } from '../lib/api';
import { useAuth } from '../auth/AuthContext';

interface WorkspaceContextValue {
  activeOrgId: string;
  activeOrg: Organisation | null;
  organisations: Organisation[];
  setActiveOrgId: (orgId: string) => void;
  refreshOrganisations: () => Promise<void>;
}

const STORAGE_KEY = 'vault.activeOrgId';

const WorkspaceContext = createContext<WorkspaceContextValue>({
  activeOrgId: '',
  activeOrg: null,
  organisations: [],
  setActiveOrgId: () => {},
  refreshOrganisations: async () => {},
});

export function WorkspaceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [organisations, setOrganisations] = useState<Organisation[]>([]);
  const [activeOrgId, setActiveOrgIdState] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });

  const setActiveOrgId = useCallback((orgId: string) => {
    setActiveOrgIdState(orgId);
    try {
      if (orgId) localStorage.setItem(STORAGE_KEY, orgId);
      else localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore storage errors
    }
  }, []);

  const refreshOrganisations = useCallback(async () => {
    if (!user) {
      setOrganisations([]);
      return;
    }
    try {
      const res = await api.organisations.listMine();
      setOrganisations(res.organisations);
      if (activeOrgId && !res.organisations.some((o) => o.orgId === activeOrgId)) {
        setActiveOrgId('');
      }
    } catch {
      // keep existing state if offline
    }
  }, [user, activeOrgId, setActiveOrgId]);

  useEffect(() => {
    void refreshOrganisations();
  }, [user?.userId]);

  const activeOrg = organisations.find((o) => o.orgId === activeOrgId) || null;

  return (
    <WorkspaceContext.Provider
      value={{
        activeOrgId: activeOrg ? activeOrg.orgId : '',
        activeOrg,
        organisations,
        setActiveOrgId,
        refreshOrganisations,
      }}
    >
      {children}
    </WorkspaceContext.Provider>
  );
}

export const useWorkspace = () => useContext(WorkspaceContext);
