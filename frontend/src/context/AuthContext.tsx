import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api';
import type { ClientProfile, FreelancerProfile, RoleType, UserSummary } from '../types/auth';

export interface RegisterOutcome {
  user: UserSummary;
  requiresEmailVerification?: boolean;
  verificationPreviewUrl?: string;
  message?: string;
}

interface AuthContextValue {
  user: UserSummary | null;
  profile: ClientProfile | FreelancerProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserSummary>;
  loginWithGoogle: (payload: { idToken?: string; accessToken?: string }) => Promise<UserSummary>;
  register: (fullName: string, email: string, password: string) => Promise<RegisterOutcome>;
  selectRole: (role: RoleType) => Promise<UserSummary>;
  refreshSession: () => Promise<UserSummary | null>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [profile, setProfile] = useState<ClientProfile | FreelancerProfile | null>(null);
  const [loading, setLoading] = useState(true);

  const refreshSession = useCallback(async (): Promise<UserSummary | null> => {
    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setProfile(null);
      setLoading(false);
      return null;
    }
    try {
      const data = await apiRequest<{
        user: UserSummary;
        profile: ClientProfile | FreelancerProfile | null;
      }>('/auth/me');
      setUser(data.user);
      setProfile(data.profile);
      return data.user;
    } catch {
      setStoredToken(null);
      setUser(null);
      setProfile(null);
      return null;
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshSession();
  }, [refreshSession]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await apiRequest<{ token: string; user: UserSummary }>('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredToken(data.token);
      const hydratedUser = await refreshSession();
      return hydratedUser ?? data.user;
    },
    [refreshSession],
  );

  const loginWithGoogle = useCallback(
    async (payload: { idToken?: string; accessToken?: string }) => {
      const data = await apiRequest<{ token: string; user: UserSummary }>('/auth/google', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setStoredToken(data.token);
      const hydratedUser = await refreshSession();
      return hydratedUser ?? data.user;
    },
    [refreshSession],
  );

  const register = useCallback(
    async (fullName: string, email: string, password: string): Promise<RegisterOutcome> => {
      const data = await apiRequest<{
        token?: string;
        user: UserSummary;
        requiresEmailVerification?: boolean;
        verificationPreviewUrl?: string;
        message?: string;
      }>('/auth/register', {
        method: 'POST',
        body: JSON.stringify({ fullName, email, password }),
      });
      if (data.token) {
        setStoredToken(data.token);
        setUser(data.user);
        setProfile(null);
      } else {
        setStoredToken(null);
        setUser(null);
        setProfile(null);
      }
      return {
        user: data.user,
        requiresEmailVerification: Boolean(data.requiresEmailVerification),
        verificationPreviewUrl: data.verificationPreviewUrl,
        message: data.message,
      };
    },
    [],
  );

  const selectRole = useCallback(
    async (role: RoleType) => {
      const data = await apiRequest<{ user: UserSummary }>('/auth/role', {
        method: 'POST',
        body: JSON.stringify({ role }),
      });
      const hydratedUser = await refreshSession();
      return hydratedUser ?? data.user;
    },
    [refreshSession],
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setProfile(null);
  }, []);

  const contextValue = useMemo(
    () => ({
      user,
      profile,
      loading,
      login,
      loginWithGoogle,
      register,
      selectRole,
      refreshSession,
      logout,
    }),
    [user, profile, loading, login, loginWithGoogle, register, selectRole, refreshSession, logout],
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
