import { useState, useCallback, useEffect } from 'react';
import type { UserPublic } from '../types';
import { api, clearAuth, getStoredToken, getStoredUser, storeAuth } from '../api';

export function useAuth() {
  const [user, setUser] = useState<UserPublic | null>(() => getStoredUser());
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) return;
    api
      .me()
      .then((res) => {
        setUser(res.user);
        storeAuth(token, res.user);
      })
      .catch(() => {
        clearAuth();
        setUser(null);
      });
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setLoading(true);
    try {
      const res = await api.login(email, password);
      storeAuth(res.token, res.user);
      setUser(res.user);
      return res.user;
    } finally {
      setLoading(false);
    }
  }, []);

  const signup = useCallback(async (email: string, password: string, name: string) => {
    setLoading(true);
    try {
      const res = await api.signup(email, password, name);
      storeAuth(res.token, res.user);
      setUser(res.user);
      return res.user;
    } finally {
      setLoading(false);
    }
  }, []);

  const logout = useCallback(() => {
    clearAuth();
    setUser(null);
  }, []);

  return { user, loading, login, signup, logout };
}
