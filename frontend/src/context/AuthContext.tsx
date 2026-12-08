import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../lib/api';
import type { ClientProfile, FreelancerProfile, RoleType, UserSummary } from '../types/auth';

interface AuthContextValue {
  user: UserSummary | null;
  profile: ClientProfile | FreelancerProfile | null;
  loading: boolean;
  login: (email: string, password: string) => Promise<UserSummary>;
  register: (fullName: string, email: string, password: string) => Promise<UserSummary>;
  selectRole: (role: RoleType) => Promise<UserSummary>;
  refreshSession: () => Promise<UserSummary | null>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<UserSummary | null>(null);
  const [profile, setProfile] = useState<ClientProfile | FreelancerProfile | null>(null);
  const [loading, setLoading] = useState(true);

  async function refreshSession(): Promise<UserSummary | null> {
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
  }

  useEffect(() => {
    void refreshSession();
  }, []);

  async function login(email: string, password: string) {
    const data = await apiRequest<{ token: string; user: UserSummary }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setStoredToken(data.token);
    const hydratedUser = await refreshSession();
    return hydratedUser ?? data.user;
  }

  async function register(fullName: string, email: string, password: string) {
    const data = await apiRequest<{ token: string; user: UserSummary }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ fullName, email, password }),
    });
    setStoredToken(data.token);
    setUser(data.user);
    setProfile(null);
    return data.user;
  }

  async function selectRole(role: RoleType) {
    const data = await apiRequest<{ user: UserSummary }>('/auth/role', {
      method: 'POST',
      body: JSON.stringify({ role }),
    });
    const hydratedUser = await refreshSession();
    return hydratedUser ?? data.user;
  }

  function logout() {
    setStoredToken(null);
    setUser(null);
    setProfile(null);
  }

  return (
    <AuthContext.Provider
      value={{ user, profile, loading, login, register, selectRole, refreshSession, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
