import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  api,
  ApiError,
  registerSessionExpiredHandler,
  setCsrfToken,
  type PublicUser,
} from '../lib/api';

export type AuthStatus = 'loading' | 'authenticated' | 'anonymous' | 'unavailable';

type AuthContextValue = {
  user: PublicUser | null;
  loading: boolean;
  status: AuthStatus;
  authError: string | null;
  signIn: (identifier: string, password: string, remember: boolean, totpCode?: string) => Promise<void>;
  signUp: (name: string, tag: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  signOutAll: () => Promise<void>;
  reauthenticate: (password: string) => Promise<void>;
  changePassword: (currentPassword: string, newPassword: string) => Promise<void>;
  refreshUser: () => Promise<void>;
  updateUser: (user: PublicUser) => void;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<PublicUser | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [authError, setAuthError] = useState<string | null>(null);
  const refreshInFlight = useRef(false);
  const authOperation = useRef(0);

  const refreshUser = useCallback(async () => {
    if (refreshInFlight.current) return;
    refreshInFlight.current = true;
    const operation = authOperation.current;
    // Keep the current route stable while revalidating; initial status is already loading.
    setAuthError(null);
    try {
      const result = await api.auth.me();
      if (operation !== authOperation.current) return;
      setUser(result.user);
      setCsrfToken(result.csrfToken);
      setStatus('authenticated');
    } catch (error) {
      if (operation !== authOperation.current) return;
      setCsrfToken(null);
      if (error instanceof ApiError && error.status === 401) {
        setUser(null);
        setStatus('anonymous');
        setAuthError(null);
        return;
      }

      // A backend outage must not masquerade as a signed-out user. Protected pages
      // show a connection state and allow a retry instead of silently redirecting.
      setUser(null);
      setStatus('unavailable');
      setAuthError(error instanceof Error ? error.message : 'Vault API is unavailable.');
    } finally {
      refreshInFlight.current = false;
    }
  }, []);

  useEffect(() => {
    const unregister = registerSessionExpiredHandler(() => {
      authOperation.current += 1;
      setUser(null);
      setCsrfToken(null);
      setStatus('anonymous');
      setAuthError(null);
    });
    const refreshWhenVisible = () => {
      if (document.visibilityState === 'visible') void refreshUser();
    };
    void refreshUser();
    window.addEventListener('focus', refreshWhenVisible);
    document.addEventListener('visibilitychange', refreshWhenVisible);
    return () => {
      unregister();
      window.removeEventListener('focus', refreshWhenVisible);
      document.removeEventListener('visibilitychange', refreshWhenVisible);
    };
  }, [refreshUser]);

  const signIn = useCallback(async (identifier: string, password: string, remember: boolean, totpCode?: string) => {
    const operation = ++authOperation.current;
    const result = await api.auth.login({
      identifier,
      password,
      remember,
      ...(totpCode ? { totpCode } : {}),
    });
    if (operation !== authOperation.current) return;
    setUser(result.user);
    setCsrfToken(result.csrfToken);
    setAuthError(null);
    setStatus('authenticated');
  }, []);

  const signUp = useCallback(async (name: string, tag: string, email: string, password: string) => {
    const operation = ++authOperation.current;
    const result = await api.auth.register({ name, tag, email, password });
    if (operation !== authOperation.current) return;
    setUser(result.user);
    setCsrfToken(result.csrfToken);
    setAuthError(null);
    setStatus('authenticated');
  }, []);

  const signOut = useCallback(async () => {
    const operation = ++authOperation.current;
    // Do not claim the session ended when the network or CSRF check failed. Keep the
    // authenticated UI available so the user can retry or revoke the session elsewhere.
    await api.auth.logout();
    if (operation !== authOperation.current) return;
    setUser(null);
    setCsrfToken(null);
    setStatus('anonymous');
    setAuthError(null);
  }, []);

  const signOutAll = useCallback(async () => {
    const operation = ++authOperation.current;
    await api.auth.logoutAll();
    if (operation !== authOperation.current) return;
    setUser(null);
    setCsrfToken(null);
    setStatus('anonymous');
    setAuthError(null);
  }, []);

  const reauthenticate = useCallback(async (password: string) => {
    const operation = ++authOperation.current;
    const result = await api.auth.reauth(password);
    if (operation !== authOperation.current) return;
    // Re-auth rotates the opaque session cookie and its CSRF token. The API client
    // stores the new token before retrying a protected action.
    setCsrfToken(result.csrfToken);
    const current = await api.auth.me();
    if (operation !== authOperation.current) return;
    setUser(current.user);
    setCsrfToken(current.csrfToken);
    setStatus('authenticated');
  }, []);

  const changePassword = useCallback(async (currentPassword: string, newPassword: string) => {
    const operation = ++authOperation.current;
    const result = await api.auth.changePassword(currentPassword, newPassword);
    if (operation !== authOperation.current) return;
    // The backend rotates this cookie, returns a new CSRF token and revokes all other sessions.
    setCsrfToken(result.csrfToken);
    const current = await api.auth.me();
    if (operation !== authOperation.current) return;
    setUser(current.user);
    setCsrfToken(current.csrfToken);
    setStatus('authenticated');
    setAuthError(null);
  }, []);

  const updateUser = useCallback((nextUser: PublicUser) => setUser(nextUser), []);

  const value = useMemo(() => ({
    user,
    loading: status === 'loading',
    status,
    authError,
    signIn,
    signUp,
    signOut,
    signOutAll,
    reauthenticate,
    changePassword,
    refreshUser,
    updateUser,
  }), [user, status, authError, signIn, signUp, signOut, signOutAll, reauthenticate, changePassword, refreshUser, updateUser]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be used inside AuthProvider');
  return value;
}
