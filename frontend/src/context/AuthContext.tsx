import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { IUser, SignupPersona, UserRole } from '@breachradar/shared';
import { authService } from '../services/authService';

type AuthSubscription = {
  id?: string;
  planId?: string | { name?: string };
  status?: string;
  billingCycle?: string;
  provider?: string;
  currentPeriodStart?: string;
  currentPeriodEnd?: string;
};

type AuthContextValue = {
  user: IUser | null;
  subscription: AuthSubscription | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<IUser>;
  register: (name: string, email: string, password: string, signupPersona: SignupPersona) => Promise<IUser>;
  logout: () => Promise<void> | void;
  refreshAuth: () => Promise<void>;
};

const STORAGE_KEY = 'breachradar-auth-state';
const AuthContext = createContext<AuthContextValue | undefined>(undefined);

const buildDemoUser = (email: string, name?: string, role: UserRole = 'user'): IUser => ({
  id: `user-${Date.now()}`,
  name: name || email.split('@')[0] || 'Security Analyst',
  email,
  emailVerified: true,
  role,
  signupPersona: 'security_professional',
  status: 'active',
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

const buildDemoSubscription = (): AuthSubscription => ({
  id: 'sub-demo',
  planId: { name: 'Starter' },
  status: 'active',
  billingCycle: 'monthly',
  provider: 'demo',
  currentPeriodStart: new Date().toISOString(),
  currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
});

const readStoredAuth = (): { user: IUser | null; subscription: AuthSubscription | null } => {
  if (typeof window === 'undefined') {
    return { user: null, subscription: null };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return { user: null, subscription: null };
    }

    const parsed = JSON.parse(raw) as { user?: IUser | null; subscription?: AuthSubscription | null };
    return {
      user: parsed.user ?? null,
      subscription: parsed.subscription ?? null,
    };
  } catch {
    return { user: null, subscription: null };
  }
};

const persistAuth = (user: IUser | null, subscription: AuthSubscription | null) => {
  if (typeof window === 'undefined') return;

  if (!user) {
    window.localStorage.removeItem(STORAGE_KEY);
    return;
  }

  window.localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      user,
      subscription,
    }),
  );
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<IUser | null>(null);
  const [subscription, setSubscription] = useState<AuthSubscription | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let isMounted = true;

    const refreshSession = async () => {
      const stored = readStoredAuth();
      if (stored.user) {
        setUser(stored.user);
        setSubscription(stored.subscription);
      }

      try {
        const authData = await authService.me();
        if (isMounted) {
          setUser(authData.user);
          const nextSub = (authData.subscription as AuthSubscription) || stored.subscription || buildDemoSubscription();
          setSubscription(nextSub);
          persistAuth(authData.user, nextSub);
        }
      } catch {
        if (isMounted) {
          setUser(null);
          setSubscription(null);
          persistAuth(null, null);
        }
      } finally {
        if (isMounted) {
          setIsLoading(false);
        }
      }
    };

    refreshSession();
    return () => {
      isMounted = false;
    };
  }, []);

  const login = async (email: string, password: string): Promise<IUser> => {
    if (!email || !password) {
      throw new Error('Email and password are required.');
    }

    const sanitizedEmail = email.trim().toLowerCase();
    const authData = await authService.login(sanitizedEmail, password);
    const nextUser = authData.user;
    const nextSubscription = (authData.subscription as AuthSubscription) || buildDemoSubscription();

    setUser(nextUser);
    setSubscription(nextSubscription);
    persistAuth(nextUser, nextSubscription);

    return nextUser;
  };

  const register = async (
    name: string,
    email: string,
    password: string,
    signupPersona: SignupPersona,
  ): Promise<IUser> => {
    if (!name.trim() || !email.trim() || !password.trim()) {
      throw new Error('Name, email, and password are required.');
    }

    if (password.length < 8) {
      throw new Error('Password must be at least 8 characters long.');
    }

    const sanitizedEmail = email.trim().toLowerCase();
    const authData = await authService.register(name.trim(), sanitizedEmail, password, signupPersona);
    const nextUser = authData.user;
    const nextSubscription = (authData.subscription as AuthSubscription) || buildDemoSubscription();

    setUser(nextUser);
    setSubscription(nextSubscription);
    persistAuth(nextUser, nextSubscription);

    return nextUser;
  };

  const refreshAuth = async () => {
    try {
      const authData = await authService.me();
      setUser(authData.user);
      const nextSub = (authData.subscription as AuthSubscription) || null;
      setSubscription(nextSub);
      persistAuth(authData.user, nextSub);
    } catch {
      // Preserve caller error handling if session expired
    }
  };

  const logout = async () => {
    setUser(null);
    setSubscription(null);
    persistAuth(null, null);
    try {
      await authService.logout();
    } catch {
      // Ignore network errors on logout
    }
  };

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      subscription,
      isAuthenticated: !!user,
      isLoading,
      login,
      register,
      logout,
      refreshAuth,
    }),
    [user, subscription, isLoading],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextValue => {
  const context = useContext(AuthContext);

  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }

  return context;
};

export default AuthContext;
