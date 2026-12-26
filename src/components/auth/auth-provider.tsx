"use client";

import { useState, useEffect, createContext, useContext, ReactNode, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { onAuthStateChanged, signOut, User as FirebaseAuthUser } from 'firebase/auth';
import { auth, messaging } from '@/lib/firebase';
import { getToken } from "firebase/messaging";
import { getDocumentById, getCachedDocSync, seedInitialAdmin, saveDocument, clearCachedUserProfiles } from '@/lib/firestore-services';
import {
  getCachedPublicCatalogSync,
  getPublicCatalog,
  isPublicCatalogConfigured,
} from '@/lib/public-catalog-client';
import { isStaffOfflineVaultActiveSync, vaultGetDoc } from '@/lib/offline-vault-db';
import {
  normalizeSecurityPolicies,
  shouldForceLogout,
  type NormalizedSecurityPolicies,
} from '@/lib/security-utils';
import type { Passenger, Employee, GeneralSettings } from '@/lib/types';

type UserRole = 'admin' | 'client' | 'employee' | null;

interface AuthContextType {
  user: (Passenger | Employee) | null;
  firebaseUser: FirebaseAuthUser | null;
  userRole: UserRole;
  availableRoles: UserRole[];
  loading: boolean;
  logoUrl: string | null;
  securityPolicies: NormalizedSecurityPolicies;
  login: (user: Passenger | Employee, firebaseUser: FirebaseAuthUser, roles: UserRole[]) => void;
}

const DEFAULT_POLICIES = normalizeSecurityPolicies(null);

const AuthContext = createContext<AuthContextType>({
  user: null,
  firebaseUser: null,
  userRole: null,
  availableRoles: [],
  loading: true,
  logoUrl: null,
  securityPolicies: DEFAULT_POLICIES,
  login: () => {},
});

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<(Passenger | Employee) | null>(null);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseAuthUser | null>(null);
  const [userRole, setUserRole] = useState<UserRole>(null);
  const [availableRoles, setAvailableRoles] = useState<UserRole[]>([]);
  const [loading, setLoading] = useState(true);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [securityPolicies, setSecurityPolicies] = useState<NormalizedSecurityPolicies>(DEFAULT_POLICIES);
  const lastActivityRef = useRef<number>(Date.now());

  const router = useRouter();

  const requestNotificationPermission = useCallback(async (currentUserId?: string) => {
    if (!messaging) return;
    try {
      const permission = await Notification.requestPermission();
      if (permission === 'granted') {
        const currentToken = await getToken(messaging, {
          vapidKey: 'BMD30s-1GFp0f1nCqcFg4J9b139Nff2XgnJj34Sg0gEwIza_I9lQ4lMhA13h1UirYyagESpI52xH1WzmsC5Tey0',
        });
        if (currentToken) {
          await saveDocument(
            'fcmTokens',
            {
              token: currentToken,
              createdAt: new Date(),
              userId: currentUserId || null,
            },
            currentToken
          );
        }
      }
    } catch (error) {
      console.error('An error occurred while retrieving token. ', error);
    }
  }, []);

  const loadInitialData = useCallback(async () => {
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    const isStaffOrAuthRoute =
      pathname.startsWith('/admin') ||
      pathname.startsWith('/employee') ||
      pathname.startsWith('/dev') ||
      pathname.startsWith('/login');

    if (!isStaffOrAuthRoute && isPublicCatalogConfigured()) {
      const cachedCatalog = getCachedPublicCatalogSync();
      const cachedGen = cachedCatalog?.settings?.general;
      if (cachedGen) {
        if (cachedGen.logoUrl) setLogoUrl(cachedGen.logoUrl);
        if (cachedGen.securityPolicies) {
          setSecurityPolicies(normalizeSecurityPolicies(cachedGen.securityPolicies));
        }
      }
      const catalog = await getPublicCatalog();
      if (catalog) {
        const gen = catalog.settings?.general;
        if (gen) {
          setLogoUrl(gen.logoUrl || null);
          setSecurityPolicies(normalizeSecurityPolicies(gen.securityPolicies));
        }
        return;
      }
    }

    const cachedSettings = getCachedDocSync<GeneralSettings>('settings', 'general');
    if (cachedSettings) {
      if (cachedSettings.logoUrl) setLogoUrl(cachedSettings.logoUrl);
      if (cachedSettings.securityPolicies) {
        setSecurityPolicies(normalizeSecurityPolicies(cachedSettings.securityPolicies));
      }
    }

    const settings = await getDocumentById<GeneralSettings>('settings', 'general');
    if (settings) {
      setLogoUrl(settings.logoUrl || null);
      setSecurityPolicies(normalizeSecurityPolicies(settings.securityPolicies));
      try {
        localStorage.setItem('ytl_general_settings', JSON.stringify(settings));
      } catch {}
    }

    if (
      isStaffOrAuthRoute &&
      typeof sessionStorage !== 'undefined' &&
      !sessionStorage.getItem('ytl_admin_seeded')
    ) {
      sessionStorage.setItem('ytl_admin_seeded', '1');
      seedInitialAdmin().catch(() => {});
    }
  }, []);

  const login = useCallback(
    (loggedInUser: Passenger | Employee, fbUser: FirebaseAuthUser, roles: UserRole[]) => {
      localStorage.setItem('ytl_available_roles', JSON.stringify(roles));
      const primaryRole = roles.includes('admin')
        ? 'admin'
        : roles.includes('employee')
        ? 'employee'
        : 'client';
      localStorage.setItem('ytl_auth_role', primaryRole);
      localStorage.setItem('ytl_user_id', loggedInUser.id);
      localStorage.setItem('ytl_session_started_at', new Date().toISOString());
      lastActivityRef.current = Date.now();

      setFirebaseUser(fbUser);
      setUser(loggedInUser);
      setAvailableRoles(roles);
      setUserRole(primaryRole);
    },
    []
  );

  const clearSession = useCallback(() => {
    setUser(null);
    setFirebaseUser(null);
    setUserRole(null);
    setAvailableRoles([]);
    clearCachedUserProfiles();
    localStorage.removeItem('ytl_auth_role');
    localStorage.removeItem('ytl_available_roles');
    localStorage.removeItem('ytl_general_settings');
    localStorage.removeItem('ytl_user_id');
    localStorage.removeItem('ytl_session_started_at');
  }, []);

  // Sync updated security policies and 2FA changes immediately across the app
  useEffect(() => {
    const onStorage = () => {
      try {
        const raw = localStorage.getItem('ytl_general_settings');
        if (raw) {
          const parsed = JSON.parse(raw) as GeneralSettings;
          setSecurityPolicies(normalizeSecurityPolicies(parsed.securityPolicies));
        }
      } catch {}
    };
    const onTwoFactorUpdated = (ev: Event) => {
      const detail = (ev as CustomEvent<{ userId?: string; twoFactor?: Employee['twoFactor'] }>).detail;
      if (!detail?.userId) return;
      setUser((prev) =>
        prev && prev.id === detail.userId ? { ...prev, twoFactor: detail.twoFactor } : prev
      );
    };
    window.addEventListener('storage', onStorage);
    window.addEventListener('ytl-user-twofactor-updated', onTwoFactorUpdated);
    return () => {
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('ytl-user-twofactor-updated', onTwoFactorUpdated);
    };
  }, []);

  // Enforce forced logout timestamp per role
  useEffect(() => {
    if (!user || !userRole) return;
    const startedAt = localStorage.getItem('ytl_session_started_at');
    const cutoff =
      userRole === 'admin'
        ? securityPolicies.admin.forceLogoutAfter
        : userRole === 'employee'
        ? securityPolicies.employees.forceLogoutAfter
        : securityPolicies.clients.forceLogoutAfter;

    if (shouldForceLogout(startedAt, cutoff)) {
      clearSession();
      signOut(auth).catch(() => {});
      router.replace('/login?reason=force_logout');
    }
  }, [user, userRole, securityPolicies, clearSession, router]);

  // Enforce inactivity auto-logout per role
  useEffect(() => {
    if (!user || !userRole) return;
    const timeoutMinutes =
      userRole === 'admin'
        ? securityPolicies.admin.sessionTimeoutMinutes
        : userRole === 'employee'
        ? securityPolicies.employees.sessionTimeoutMinutes
        : securityPolicies.clients.sessionTimeoutMinutes;

    if (!timeoutMinutes || timeoutMinutes <= 0) return;

    const timeoutMs = timeoutMinutes * 60 * 1000;
    lastActivityRef.current = Date.now();

    const bumpActivity = () => {
      lastActivityRef.current = Date.now();
    };

    const events: (keyof WindowEventMap)[] = ['mousedown', 'keydown', 'touchstart', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, bumpActivity, { passive: true }));

    const interval = setInterval(() => {
      // Never force-logout an Admin or authorized Company PC Employee while working offline
      if (
        typeof navigator !== 'undefined' &&
        !navigator.onLine &&
        (userRole === 'admin' || userRole === 'employee') &&
        isStaffOfflineVaultActiveSync()
      ) {
        return;
      }
      if (Date.now() - lastActivityRef.current >= timeoutMs) {
        clearSession();
        signOut(auth).catch(() => {});
        router.replace('/login?reason=inactivity');
      }
    }, 30_000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bumpActivity));
      clearInterval(interval);
    };
  }, [user, userRole, securityPolicies, clearSession, router]);

  useEffect(() => {
    loadInitialData();

    try {
      const savedRole = localStorage.getItem('ytl_auth_role') as UserRole;
      const savedUserId = localStorage.getItem('ytl_user_id');
      if (savedRole && savedUserId) {
        const colName =
          savedRole === 'admin' ? 'admin' : savedRole === 'employee' ? 'employees' : 'passengers';
        const cachedUser = getCachedDocSync<Passenger | Employee>(colName, savedUserId);
        if (cachedUser) {
          const rolesStr = localStorage.getItem('ytl_available_roles');
          const allRoles = rolesStr ? JSON.parse(rolesStr) : [savedRole];
          setUser(cachedUser);
          setAvailableRoles(allRoles);
          setUserRole(savedRole);
          setLoading(false);
        }
      }
    } catch {}

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (fbUser && fbUser.emailVerified) {
        setFirebaseUser(fbUser);
        const role = localStorage.getItem('ytl_auth_role') as UserRole;
        const userId = localStorage.getItem('ytl_user_id');

        if (role && userId) {
          const colName =
            role === 'admin' ? 'admin' : role === 'employee' ? 'employees' : 'passengers';
          const cachedUser = getCachedDocSync<Passenger | Employee>(colName, userId);
          if (cachedUser) {
            const rolesStr = localStorage.getItem('ytl_available_roles');
            const allRoles = rolesStr ? JSON.parse(rolesStr) : [role];
            setUser(cachedUser);
            setAvailableRoles(allRoles);
            setUserRole(role);
            setLoading(false);
          }

          const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine;
          let userData = null;
          if (!isDeviceOffline) {
            if (role === 'admin') userData = await getDocumentById<Employee>('admin', userId);
            else if (role === 'employee')
              userData = await getDocumentById<Employee>('employees', userId);
            else if (role === 'client')
              userData = await getDocumentById<Passenger>('passengers', userId);
          } else {
            userData = cachedUser || (await vaultGetDoc<Passenger | Employee>(colName, userId));
          }

          if (userData && !(userData as any).suspended) {
            const rolesStr = localStorage.getItem('ytl_available_roles');
            const allRoles = rolesStr ? JSON.parse(rolesStr) : role ? [role] : [];
            setUser(userData);
            setAvailableRoles(allRoles);
            setUserRole(role);
          } else if (!isDeviceOffline) {
            clearSession();
          }
        }
      } else {
        const isDeviceOffline = typeof navigator !== 'undefined' && !navigator.onLine;
        const savedRole = localStorage.getItem('ytl_auth_role') as UserRole;
        const savedUserId = localStorage.getItem('ytl_user_id');
        if (
          isDeviceOffline &&
          (savedRole === 'admin' || savedRole === 'employee') &&
          savedUserId &&
          isStaffOfflineVaultActiveSync()
        ) {
          const colName = savedRole === 'admin' ? 'admin' : 'employees';
          const fallbackProfile =
            getCachedDocSync<Employee>(colName, savedUserId) ||
            (await vaultGetDoc<Employee>(colName, savedUserId));
          if (fallbackProfile) {
            const rolesStr = localStorage.getItem('ytl_available_roles');
            const allRoles = rolesStr ? JSON.parse(rolesStr) : [savedRole];
            setUser(fallbackProfile);
            setAvailableRoles(allRoles);
            setUserRole(savedRole);
            setLoading(false);
            return;
          }
        }
        clearSession();
      }
      setLoading(false);
    });

    return () => unsubscribe();
  }, [login, loadInitialData, clearSession]);

  return (
    <AuthContext.Provider
      value={{
        user,
        firebaseUser,
        userRole,
        availableRoles,
        loading,
        logoUrl,
        securityPolicies,
        login,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
