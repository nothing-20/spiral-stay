import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, signOut, User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, updateDoc } from 'firebase/firestore';
import { auth, db, isFirebaseConfigured } from '../firebase/config';
import { UserProfile, UserRole } from '../types/user';
import { cloudSyncService } from '../services/cloudSyncService';
import { migrationService } from '../services/migrationService';

const MOCK_USER_KEY = 'hostelos_mock_user';
const MOCK_ACCOUNTS_KEY = 'hostelos_mock_accounts';
export const REGISTRATION_LOCK_KEY = 'hostelos_registration_in_progress';

export interface MockAccountRecord {
  uid: string;
  email: string;
  role: UserRole;
  displayName: string;
  createdAt: string;
}

const DEFAULT_MOCK_ACCOUNTS: MockAccountRecord[] = [
  {
    uid: 'mock-uid-owner',
    email: 'owner@hostelos.com',
    role: 'owner',
    displayName: 'Geetha Krishna (Owner)',
    createdAt: '2026-07-01T09:00:00Z',
  },
  {
    uid: 'mock-uid-ops',
    email: 'ops@hostelos.com',
    role: 'operations',
    displayName: 'Operations Staff',
    createdAt: '2026-07-01T09:00:00Z',
  },
];

export const getMockAccounts = (): MockAccountRecord[] => {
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

const VALID_ROLES: UserRole[] = ['owner', 'operations', 'customer', 'waiter', 'kitchen', 'super_admin'];

const normalizeRole = (role: unknown): UserRole => {
  if (typeof role === 'string' && (VALID_ROLES as string[]).includes(role)) {
    return role as UserRole;
  }
  return 'operations';
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const isMockMode = !isFirebaseConfigured;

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
  const [loading, setLoading] = useState<boolean>(() => !isMockMode);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const setSessionUser = (profile: UserProfile) => {
    setAuthError(null);
    setUser(profile);
    if (isMockMode) {
      localStorage.setItem(MOCK_USER_KEY, JSON.stringify(profile));
    } else if (profile.hostelId && cloudSyncService.getActiveHostelId() !== profile.hostelId) {
      cloudSyncService.startRealtimeSync(profile.hostelId, profile.uid, profile.role);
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

  const logout = async () => {
    try {
      cloudSyncService.stopRealtimeSync();
      if (!isMockMode) {
        cloudSyncService.clearLocalTenantCache();
      }
      localStorage.removeItem(MOCK_USER_KEY);
      localStorage.removeItem('pending_registration_role');
      localStorage.removeItem(REGISTRATION_LOCK_KEY);
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith('role_')) {
          localStorage.removeItem(key);
        }
      });
      if (auth) {
        await signOut(auth);
      }
    } catch (err) {
      console.error('[AUTH] Logout error:', err);
    } finally {
      setUser(null);
      setAuthError(null);
    }
  };

  useEffect(() => {
    if (isMockMode || !auth || !db) {
      return;
    }

    const firestore = db;
    const firebaseAuth = auth;
    const unsubscribe = onAuthStateChanged(firebaseAuth, async (firebaseUser: FirebaseUser | null) => {
      setAuthError(null);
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
            cloudSyncService.stopRealtimeSync();
            await signOut(firebaseAuth);
            setAuthError(
              'No hostel membership profile was found for this account. Please register a new Hostel/PG or sign up with a staff invite code.'
            );
            setUser(null);
            return;
          }

          const profileData = userDoc.data() as Omit<UserProfile, 'uid'>;
          if (profileData.status === 'disabled') {
            cloudSyncService.stopRealtimeSync();
            await signOut(firebaseAuth);
            setAuthError('This operator account has been disabled by the hostel owner.');
            setUser(null);
            return;
          }

          const role = normalizeRole(profileData.role);
          const resolvedProfile: UserProfile = {
            uid: firebaseUser.uid,
            ...profileData,
            role,
          };

          if (resolvedProfile.hostelId) {
            await migrationService.inspectAndAutoMigrate(
              resolvedProfile.hostelId,
              resolvedProfile.displayName || resolvedProfile.email,
              resolvedProfile.role
            );
            cloudSyncService.startRealtimeSync(
              resolvedProfile.hostelId,
              resolvedProfile.uid,
              resolvedProfile.role
            );
          }

          updateDoc(userDocRef, { lastLogin: new Date().toISOString() }).catch(() => {
            // Non-critical login timestamp update
          });

          setUser(resolvedProfile);
          localStorage.removeItem('pending_registration_role');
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
        cloudSyncService.stopRealtimeSync();
        setUser(null);
        setLoading(false);
        setProfileLoading(false);
      }
    });

    return () => unsubscribe();
  }, [isMockMode]);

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
