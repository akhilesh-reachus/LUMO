import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { apiRequest, getStoredToken, setStoredToken } from '../services/apiClient';
import type { AuthUser } from '../types';

interface AuthContextValue {
  user: AuthUser | null;
  loading: boolean;
  authError: string | null;
  allowPublicRegistration: boolean;
  login: (params: { identifier: string; password: string }) => Promise<boolean>;
  register: (params: {
    fullName: string;
    email: string;
    username?: string;
    password: string;
  }) => Promise<boolean>;
  changePassword: (params: {
    currentPassword: string;
    newPassword: string;
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  logout: () => void;
  clearAuthError: () => void;
  refreshUser: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [allowPublicRegistration, setAllowPublicRegistration] = useState<boolean>(false);

  const refreshUser = useCallback(async () => {
    try {
      const cfg = await apiRequest<{ allowPublicRegistration: boolean }>('/api/auth/config');
      setAllowPublicRegistration(Boolean(cfg.allowPublicRegistration));
    } catch {
      setAllowPublicRegistration(false);
    }

    const token = getStoredToken();
    if (!token) {
      setUser(null);
      setLoading(false);
      return;
    }

    try {
      const res = await apiRequest<{ user: AuthUser }>('/api/auth/me');
      setUser(res.user);
    } catch {
      setStoredToken(null);
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
  }, [refreshUser]);

  const login = useCallback(async (params: { identifier: string; password: string }) => {
    setAuthError(null);
    try {
      const res = await apiRequest<{ accessToken: string; user: AuthUser }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify(params),
      });
      setStoredToken(res.accessToken);
      setUser(res.user);
      return true;
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      setAuthError(msg);
      return false;
    }
  }, []);

  const register = useCallback(
    async (params: { fullName: string; email: string; username?: string; password: string }) => {
      setAuthError(null);
      try {
        const res = await apiRequest<{ accessToken: string; user: AuthUser }>(
          '/api/auth/register',
          {
            method: 'POST',
            body: JSON.stringify(params),
          }
        );
        setStoredToken(res.accessToken);
        setUser(res.user);
        return true;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Account creation failed.';
        setAuthError(msg);
        return false;
      }
    },
    []
  );

  const changePassword = useCallback(
    async (params: { currentPassword: string; newPassword: string }) => {
      try {
        const res = await apiRequest<{
          message: string;
          accessToken: string;
        }>('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify(params),
        });
        setStoredToken(res.accessToken);
        return { ok: true, message: res.message };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Failed to update password.',
        };
      }
    },
    []
  );

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setAuthError(null);
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        authError,
        allowPublicRegistration,
        login,
        register,
        changePassword,
        logout,
        clearAuthError,
        refreshUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
