import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, onSnapshot, updateDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import {
  auth,
  db,
  functions,
  isFirebaseConfigured,
  isProductionRuntime,
  purgeFirestorePersistenceAndReset,
  terminateFirestoreInstance,
} from '../firebase/config';
import { UserProfile, UserRole } from '../types/user';
import { cloudSyncService } from '../services/cloudSyncService';
import { migrationService } from '../services/migrationService';
import { pushNotificationService } from '../services/pushNotificationService';
import { isNativePlatform } from '../services/nativeMobileService';

const MOCK_USER_KEY = 'hostelos_mock_user';
const MOCK_ACCOUNTS_KEY = 'hostelos_mock_accounts';
const ACTIVE_SESSION_KEY = 'hostelos_active_session';
const SESSION_CHANNEL_NAME = 'hostelos_session_channel';
export const REGISTRATION_LOCK_KEY = 'hostelos_registration_in_progress';

export interface MockAccountRecord {
  uid: string;
  email: string;
  role: UserRole;
  displayName: string;
  linkedStudentId?: string;
  createdAt: string;
}

const DEFAULT_MOCK_ACCOUNTS: MockAccountRecord[] = [
  {
    uid: 'mock-uid-super-admin',
    email: 'superadmin@hostelos.com',
    role: 'super_admin',
    displayName: 'Platform Super Admin',
    createdAt: '2026-07-01T09:00:00Z',
  },
  {
    uid: 'mock-uid-owner',
    email: 'owner@hostelos.com',
    role: 'org_owner',
    displayName: 'Geetha Krishna (Owner)',
    createdAt: '2026-07-01T09:00:00Z',
  },
  {
    uid: 'mock-uid-ops',
    email: 'ops@hostelos.com',
    role: 'property_manager',
    displayName: 'Operations Staff',
    createdAt: '2026-07-01T09:00:00Z',
  },
  {
    uid: 'mock-uid-accountant',
    email: 'accountant@hostelos.com',
    role: 'accountant',
    displayName: 'Finance Accountant',
    createdAt: '2026-07-01T09:00:00Z',
  },
  {
    uid: 'mock-uid-receptionist',
    email: 'reception@hostelos.com',
    role: 'receptionist',
    displayName: 'Front Desk Receptionist',
    createdAt: '2026-07-01T09:00:00Z',
  },
  {
    uid: 'mock-uid-tenant',
    email: 'tenant@hostelos.com',
    role: 'tenant',
    displayName: 'Ramesh Kumar (Resident)',
    linkedStudentId: 'STU-94821',
    createdAt: '2026-07-01T09:00:00Z',
  },
];

export const getMockAccounts = (): MockAccountRecord[] => {
  // Never expose or load sandbox/mock accounts (including mock Super Admin) in production builds
  if (isProductionRuntime || isFirebaseConfigured) {
    return [];
  }
  try {
    const raw = localStorage.getItem(MOCK_ACCOUNTS_KEY);
    if (!raw) {
      localStorage.setItem(MOCK_ACCOUNTS_KEY, JSON.stringify(DEFAULT_MOCK_ACCOUNTS));
      return DEFAULT_MOCK_ACCOUNTS;
    }
    const parsed = JSON.parse(raw) as MockAccountRecord[];
    return Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_MOCK_ACCOUNTS;
  } catch {
    return DEFAULT_MOCK_ACCOUNTS;
  }
};

export const saveMockAccount = (account: MockAccountRecord): void => {
  if (isProductionRuntime || isFirebaseConfigured) {
    return;
  }
  const existing = getMockAccounts().filter(
    (a) => a.email.toLowerCase() !== account.email.toLowerCase()
  );
  localStorage.setItem(MOCK_ACCOUNTS_KEY, JSON.stringify([...existing, account]));
};

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  profileLoading: boolean;
  role: UserRole | null;
  isAuthenticated: boolean;
  isMockMode: boolean;
  authError: string | null;
  setSessionUser: (profile: UserProfile) => void;
  updateUser: (updatedFields: Partial<UserProfile>) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  profileLoading: false,
  role: null,
  isAuthenticated: false,
  isMockMode: !isFirebaseConfigured,
  authError: null,
  setSessionUser: () => {},
  updateUser: () => {},
  logout: async () => {},
});

const VALID_ROLES: UserRole[] = [
  'super_admin',
  'org_owner',
  'org_admin',
  'property_manager',
  'accountant',
  'receptionist',
  'staff',
  'tenant',
  'owner',
  'operations',
  'customer',
  'waiter',
  'kitchen',
];

const normalizeRole = (role: unknown): UserRole => {
  if (typeof role === 'string' && (VALID_ROLES as string[]).includes(role)) {
    return role as UserRole;
  }
  return 'receptionist';
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isMockMode = !isFirebaseConfigured && !isProductionRuntime;
  const misconfiguredProd = isProductionRuntime && !isFirebaseConfigured;

  const [user, setUser] = useState<UserProfile | null>(() => {
    if (!isMockMode) return null;
    try {
      const stored = localStorage.getItem(MOCK_USER_KEY);
      if (!stored) return null;
      const parsed = JSON.parse(stored) as UserProfile;
      return { ...parsed, role: normalizeRole(parsed.role) };
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(() => !isMockMode && !misconfiguredProd);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(() =>
    misconfiguredProd
      ? 'Production configuration error: Firebase environment variables are missing and Sandbox Mock Mode is disabled.'
      : null
  );
  const [firebaseEpoch, setFirebaseEpoch] = useState<number>(0);
  const activeProfileUnsubRef = useRef<(() => void) | null>(null);
  const activeSessionRef = useRef<{ uid: string; hostelId?: string } | null>(null);

  const broadcastSessionEvent = (payload: {
    type: 'SESSION_LOGOUT' | 'SESSION_PURGE' | 'SESSION_ACTIVE';
    uid?: string;
    hostelId?: string;
  }) => {
    try {
      if (typeof BroadcastChannel !== 'undefined') {
        const channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
        channel.postMessage(payload);
        channel.close();
      }
    } catch {
      // BroadcastChannel unavailable in restricted contexts; localStorage storage event still fires
    }
  };

  const setSessionUser = (profile: UserProfile) => {
    setAuthError(null);
    activeSessionRef.current = { uid: profile.uid, hostelId: profile.hostelId };
    setUser(profile);
    if (isMockMode) {
      localStorage.setItem(MOCK_USER_KEY, JSON.stringify(profile));
    } else {
      localStorage.setItem(
        ACTIVE_SESSION_KEY,
        JSON.stringify({ uid: profile.uid, hostelId: profile.hostelId || '', role: profile.role })
      );
      if (profile.hostelId) {
        cloudSyncService.setCacheOwner(profile.hostelId, profile.uid);
        if (cloudSyncService.getActiveHostelId() !== profile.hostelId) {
          cloudSyncService.startRealtimeSync(
            profile.hostelId,
            profile.uid,
            profile.role,
            profile.linkedStudentId,
            profile.organisationId
          );
        }
      }
      broadcastSessionEvent({
        type: 'SESSION_ACTIVE',
        uid: profile.uid,
        hostelId: profile.hostelId,
      });
    }
  };

  const updateUser = (updatedFields: Partial<UserProfile>) => {
    setUser((prev) => {
      if (!prev) return null;
      // Prevent self-service role escalation through profile updates
      const { role: _ignoredRole, ...safeFields } = updatedFields;
      const next = { ...prev, ...safeFields };
      if (isMockMode) {
        localStorage.setItem(MOCK_USER_KEY, JSON.stringify(next));
      }
      return next;
    });
  };

  const clearClientSessionState = (reason?: string | null) => {
    if (activeProfileUnsubRef.current) {
      activeProfileUnsubRef.current();
      activeProfileUnsubRef.current = null;
    }
    cloudSyncService.stopRealtimeSync();
    cloudSyncService.clearLocalTenantCache();
    cloudSyncService.clearCacheOwner();
    activeSessionRef.current = null;
    localStorage.removeItem(MOCK_USER_KEY);
    localStorage.removeItem(ACTIVE_SESSION_KEY);
    localStorage.removeItem('pending_registration_role');
    localStorage.removeItem(REGISTRATION_LOCK_KEY);
    Object.keys(localStorage).forEach((key) => {
      if (key.startsWith('role_')) {
        localStorage.removeItem(key);
      }
    });
    setUser(null);
    if (reason !== undefined) {
      setAuthError(reason);
    }
  };

  const logout = async () => {
    try {
      const activeUid = activeSessionRef.current?.uid || user?.uid;
      if (activeUid && isNativePlatform() && !isMockMode) {
        await pushNotificationService.unregisterDeviceForUser(activeUid).catch(() => {});
      }
      broadcastSessionEvent({ type: 'SESSION_LOGOUT' });
      clearClientSessionState(null);
      if (auth) {
        await signOut(auth);
      }
      if (!isMockMode) {
        await new Promise((resolve) => setTimeout(resolve, 120));
        await purgeFirestorePersistenceAndReset({ reinitialize: true });
      }
    } catch (err) {
      console.error('[AUTH] Logout error:', err);
    } finally {
      setUser(null);
      setAuthError(null);
    }
  };

  // Coordinate session switches and logouts cleanly across multiple open browser tabs
  useEffect(() => {
    if (isMockMode) return;

    const handleCrossTabSignal = async (eventData: {
      type?: string;
      uid?: string;
      hostelId?: string;
    }) => {
      if (eventData.type === 'SESSION_LOGOUT') {
        if (activeProfileUnsubRef.current) {
          activeProfileUnsubRef.current();
          activeProfileUnsubRef.current = null;
        }
        cloudSyncService.stopRealtimeSync();
        cloudSyncService.clearLocalTenantCache();
        activeSessionRef.current = null;
        await terminateFirestoreInstance();
        setUser(null);
      } else if (eventData.type === 'SESSION_PURGE') {
        cloudSyncService.stopRealtimeSync();
        await terminateFirestoreInstance();
      } else if (eventData.type === 'SESSION_ACTIVE') {
        const current = activeSessionRef.current;
        if (current && (current.uid !== eventData.uid || current.hostelId !== eventData.hostelId)) {
          cloudSyncService.stopRealtimeSync();
          cloudSyncService.clearLocalTenantCache();
          await terminateFirestoreInstance();
          setUser(null);
          setAuthError('Signed in with a different operator account in another tab.');
        }
      }
    };

    const onStorage = (e: StorageEvent) => {
      if (e.key !== ACTIVE_SESSION_KEY) return;
      if (!e.newValue) {
        void handleCrossTabSignal({ type: 'SESSION_LOGOUT' });
      } else {
        try {
          const parsed = JSON.parse(e.newValue) as { uid?: string; hostelId?: string };
          void handleCrossTabSignal({
            type: 'SESSION_ACTIVE',
            uid: parsed.uid,
            hostelId: parsed.hostelId,
          });
        } catch {
          // ignore malformed payload
        }
      }
    };

    let channel: BroadcastChannel | null = null;
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        channel = new BroadcastChannel(SESSION_CHANNEL_NAME);
        channel.onmessage = (msg) => {
          if (msg?.data && typeof msg.data === 'object') {
            void handleCrossTabSignal(msg.data as { type?: string; uid?: string; hostelId?: string });
          }
        };
      } catch {
        channel = null;
      }
    }

    const onFirebaseReinit = () => {
      setFirebaseEpoch((prev) => prev + 1);
    };

    window.addEventListener('storage', onStorage);
    window.addEventListener('hostelos_firebase_reinit', onFirebaseReinit);
    return () => {
      channel?.close();
      window.removeEventListener('storage', onStorage);
      window.removeEventListener('hostelos_firebase_reinit', onFirebaseReinit);
    };
  }, [isMockMode]);

  useEffect(() => {
    if (isMockMode || !auth || !db) {
      return;
    }

    const firestore = db;
    const firebaseAuth = auth;
    const unsubscribe = onAuthStateChanged(firebaseAuth, async (firebaseUser: FirebaseUser | null) => {
      setAuthError(null);
      if (activeProfileUnsubRef.current) {
        activeProfileUnsubRef.current();
        activeProfileUnsubRef.current = null;
      }

      if (firebaseUser) {
        setProfileLoading(true);
        try {
          const userDocRef = doc(firestore, 'users', firebaseUser.uid);
          let userDoc = await getDoc(userDocRef);

          // If registration batch is actively committing, wait briefly for users/{uid}
          if (!userDoc.exists() && localStorage.getItem(REGISTRATION_LOCK_KEY) === '1') {
            for (let attempt = 0; attempt < 8; attempt += 1) {
              await new Promise((resolve) => setTimeout(resolve, 250));
              userDoc = await getDoc(userDocRef);
              if (userDoc.exists()) break;
            }
          }

          if (!userDoc.exists()) {
            if (isNativePlatform()) {
              await pushNotificationService.unregisterDeviceForUser(firebaseUser.uid).catch(() => undefined);
            }
            clearClientSessionState(
              'No hostel membership profile was found for this account. Please register a new Hostel/PG or sign up with a staff invite code.'
            );
            await signOut(firebaseAuth);
            return;
          }

          const profileData = userDoc.data() as Omit<UserProfile, 'uid'>;
          if (profileData.status === 'disabled') {
            if (isNativePlatform()) {
              await pushNotificationService.unregisterDeviceForUser(firebaseUser.uid).catch(() => undefined);
            }
            clearClientSessionState('This operator account has been disabled by the hostel owner.');
            await signOut(firebaseAuth);
            await purgeFirestorePersistenceAndReset({ reinitialize: true });
            return;
          }

          const role = normalizeRole(profileData.role);
          const resolvedProfile: UserProfile = {
            uid: firebaseUser.uid,
            ...profileData,
            role,
          };

          if (resolvedProfile.hostelId) {
            // If cached data on disk/localStorage belongs to a different tenant or operator, purge IndexedDB + local cache BEFORE reading/syncing!
            if (cloudSyncService.hasCacheOwnerMismatch(resolvedProfile.hostelId, resolvedProfile.uid)) {
              broadcastSessionEvent({ type: 'SESSION_PURGE' });
              cloudSyncService.stopRealtimeSync();
              cloudSyncService.clearLocalTenantCache();
              cloudSyncService.setCacheOwner(resolvedProfile.hostelId, resolvedProfile.uid);
              await new Promise((resolve) => setTimeout(resolve, 120));
              await purgeFirestorePersistenceAndReset({ reinitialize: true });
              return;
            }

            cloudSyncService.setCacheOwner(resolvedProfile.hostelId, resolvedProfile.uid);
            await migrationService.inspectAndAutoMigrate(
              resolvedProfile.hostelId,
              resolvedProfile.displayName || resolvedProfile.email,
              resolvedProfile.role
            );
            cloudSyncService.startRealtimeSync(
              resolvedProfile.hostelId,
              resolvedProfile.uid,
              resolvedProfile.role,
              resolvedProfile.linkedStudentId,
              resolvedProfile.organisationId
            );

            // Sync custom claims non-blockingly so Storage rules work cleanly with named Firestore DB (`default`)
            if (functions) {
              void firebaseUser
                .getIdTokenResult()
                .then(async (tokenResult) => {
                  const c = tokenResult.claims;
                  const needsSync =
                    c.hostelId !== resolvedProfile.hostelId ||
                    c.role !== resolvedProfile.role ||
                    (resolvedProfile.linkedStudentId || null) !== (c.linkedStudentId || null);
                  if (needsSync && functions) {
                    const syncFn = httpsCallable(functions, 'syncStorageClaims');
                    await syncFn({});
                    await firebaseUser.getIdToken(true);
                  }
                })
                .catch(() => {
                  // Non-blocking: Storage service provides encrypted Firestore fallback when claims callable is unavailable
                });
            }
          }

          // Live listener on users/{uid}: immediately revoke access if owner disables this account mid-session
          activeProfileUnsubRef.current = onSnapshot(userDocRef, async (snap) => {
            if (!snap.exists()) {
              if (isNativePlatform()) {
                await pushNotificationService.unregisterDeviceForUser(firebaseUser.uid).catch(() => undefined);
              }
              clearClientSessionState('Your operator profile was removed by the administrator.');
              await signOut(firebaseAuth).catch(() => undefined);
              await purgeFirestorePersistenceAndReset({ reinitialize: true });
              return;
            }
            const liveData = snap.data() as Omit<UserProfile, 'uid'>;
            if (liveData.status === 'disabled') {
              if (isNativePlatform()) {
                await pushNotificationService.unregisterDeviceForUser(firebaseUser.uid).catch(() => undefined);
              }
              clearClientSessionState('Your operator account has been disabled by the hostel owner.');
              await signOut(firebaseAuth).catch(() => undefined);
              await purgeFirestorePersistenceAndReset({ reinitialize: true });
              return;
            }
            const nextLiveRole = normalizeRole(liveData.role);
            setUser((prev) => {
              if (!prev || prev.role === nextLiveRole) return prev;
              if (prev.hostelId) {
                cloudSyncService.setSessionContext(prev.hostelId, prev.uid, nextLiveRole);
              }
              return { ...prev, role: nextLiveRole };
            });
          });

          updateDoc(userDocRef, { lastLogin: new Date().toISOString() }).catch(() => {
            // Non-critical login timestamp update
          });

          activeSessionRef.current = {
            uid: resolvedProfile.uid,
            hostelId: resolvedProfile.hostelId,
          };
          localStorage.setItem(
            ACTIVE_SESSION_KEY,
            JSON.stringify({
              uid: resolvedProfile.uid,
              hostelId: resolvedProfile.hostelId || '',
              role: resolvedProfile.role,
            })
          );
          broadcastSessionEvent({
            type: 'SESSION_ACTIVE',
            uid: resolvedProfile.uid,
            hostelId: resolvedProfile.hostelId,
          });

          setUser(resolvedProfile);
          localStorage.removeItem('pending_registration_role');

          if (isNativePlatform() && !isMockMode) {
            void pushNotificationService
              .registerDeviceForUser({
                uid: resolvedProfile.uid,
                hostelId: resolvedProfile.hostelId,
                organisationId: resolvedProfile.organisationId,
                onNotificationRoute: (route) => {
                  if (route && route.startsWith('/')) {
                    window.dispatchEvent(new CustomEvent('hostelos_push_route', { detail: route }));
                  }
                },
              })
              .catch(() => {});
          }
        } catch (err) {
          console.error('[AUTH] Error loading profile from Firestore:', err);
          setAuthError(
            'Your account was authenticated, but your application profile could not be loaded. Please try again or contact your administrator.'
          );
          setUser(null);
        } finally {
          setProfileLoading(false);
          setLoading(false);
        }
      } else {
        if (isNativePlatform()) {
          void pushNotificationService.unregisterDeviceForUser(null);
        }
        cloudSyncService.stopRealtimeSync();
        activeSessionRef.current = null;
        setUser(null);
        setLoading(false);
        setProfileLoading(false);
      }
    });

    return () => {
      unsubscribe();
      if (activeProfileUnsubRef.current) {
        activeProfileUnsubRef.current();
        activeProfileUnsubRef.current = null;
      }
    };
  }, [isMockMode, firebaseEpoch]);

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        profileLoading,
        role: user ? user.role : null,
        isAuthenticated: !!user,
        isMockMode,
        authError,
        setSessionUser,
        updateUser,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
