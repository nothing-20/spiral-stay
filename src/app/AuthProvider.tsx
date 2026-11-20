import React, { createContext, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, User as FirebaseUser } from 'firebase/auth';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { auth, db } from '../firebase/config';
import { UserProfile, UserRole } from '../types/user';

import { signOut } from 'firebase/auth';
import { getDashboardRoute } from '../utils/navigation';

interface AuthContextType {
  user: UserProfile | null;
  loading: boolean;
  profileLoading: boolean;
  role: UserRole | null;
  isAuthenticated: boolean;
  authError: string | null;
  updateRole: (newRole: UserRole) => Promise<void>;
  updateUser: (updatedFields: Partial<UserProfile>) => void;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  loading: true,
  profileLoading: false,
  role: null,
  isAuthenticated: false,
  authError: null,
  updateRole: async () => {},
  updateUser: () => {},
  logout: async () => {},
});

const inferRoleFromEmail = (email?: string | null): UserRole => {
  if (!email) return 'operations';
  const cleanEmail = email.toLowerCase();
  if (cleanEmail === 'owner@hostelos.com' || cleanEmail.includes('owner') || cleanEmail.startsWith('owner')) {
    return 'owner';
  }
  return 'operations';
};

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [profileLoading, setProfileLoading] = useState<boolean>(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const updateRole = async (newRole: UserRole) => {
    setUser((prev) => (prev ? { ...prev, role: newRole } : null));

    if (user?.uid) {
      localStorage.setItem(`role_${user.uid}`, newRole);
    }
    if (user?.email) {
      localStorage.setItem(`role_${user.email.toLowerCase()}`, newRole);
    }

    const storedMock = localStorage.getItem("hostelos_mock_user");
    if (storedMock) {
      try {
        const parsed = JSON.parse(storedMock);
        localStorage.setItem("hostelos_mock_user", JSON.stringify({ ...parsed, role: newRole }));
      } catch (e) {
        // Ignore mock JSON parse error
      }
    }

    if (auth.currentUser && user?.uid === auth.currentUser.uid) {
      try {
        const userDocRef = doc(db, 'users', user.uid);
        await setDoc(userDocRef, { role: newRole }, { merge: true });
        console.log(`[AUTH] Role updated in Firestore to '${newRole}' for user ${user.uid}`);
      } catch (err) {
        console.error("[AUTH] Error updating role in Firestore:", err);
      }
    }
  };

  const updateUser = (updatedFields: Partial<UserProfile>) => {
    setUser((prev) => (prev ? { ...prev, ...updatedFields } : null));
  };

  const logout = async () => {
    try {
      localStorage.removeItem("hostelos_mock_user");
      localStorage.removeItem("pending_registration_role");
      Object.keys(localStorage).forEach((key) => {
        if (key.startsWith("role_")) {
          localStorage.removeItem(key);
        }
      });
      await signOut(auth);
      console.log("[AUTH] Signed out successfully & session storage purged");
    } catch (err) {
      console.error("[AUTH] Logout error:", err);
    } finally {
      setUser(null);
      setAuthError(null);
    }
  };

  useEffect(() => {
    const isMockFirebase =
      !import.meta.env.VITE_FIREBASE_API_KEY ||
      import.meta.env.VITE_FIREBASE_API_KEY === "mock-api-key";

    const getMockUser = (): UserProfile | null => {
      const stored = localStorage.getItem("hostelos_mock_user");
      if (stored) {
        try {
          return JSON.parse(stored);
        } catch {
          return null;
        }
      }
      return null;
    };

    if (isMockFirebase) {
      const mock = getMockUser();
      setUser(mock);
      setLoading(false);
      if (mock) {
        console.log("[AUTH] Mock Session Active. Role:", mock.role, "Route:", getDashboardRoute(mock.role));
      }
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser: FirebaseUser | null) => {
      setAuthError(null);
      if (firebaseUser) {
        setProfileLoading(true);
        console.log("[AUTH] Firebase user authenticated:", firebaseUser.uid, firebaseUser.email);
        try {
          const userDocRef = doc(db, 'users', firebaseUser.uid);
          const userDoc = await getDoc(userDocRef);

          const storedRoleByUid = localStorage.getItem(`role_${firebaseUser.uid}`) as UserRole | null;
          const storedRoleByEmail = firebaseUser.email
            ? (localStorage.getItem(`role_${firebaseUser.email.toLowerCase()}`) as UserRole | null)
            : null;
          const pendingRole = localStorage.getItem('pending_registration_role') as UserRole | null;
          const inferredRole = inferRoleFromEmail(firebaseUser.email);

          const defaultFallbackRole: UserRole =
            storedRoleByUid || storedRoleByEmail || pendingRole || inferredRole;

          if (userDoc.exists()) {
            const profileData = userDoc.data() as Omit<UserProfile, 'uid'>;
            let role = (profileData.role as UserRole) || defaultFallbackRole;

            if (inferredRole === 'owner' && role !== 'owner') {
              role = 'owner';
              await setDoc(userDocRef, { role: 'owner' }, { merge: true });
            }

            const updatedProfile: UserProfile = {
              uid: firebaseUser.uid,
              ...profileData,
              role,
            };
            setUser(updatedProfile);
            localStorage.setItem(`role_${firebaseUser.uid}`, role);
            console.log("[AUTH] Profile loaded:", updatedProfile);
            console.log("[AUTH] Resolved role:", role);
            console.log("[AUTH] Dashboard route:", getDashboardRoute(role));
          } else {
            const newProfile: UserProfile = {
              uid: firebaseUser.uid,
              email: firebaseUser.email || '',
              role: defaultFallbackRole,
              displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'Staff Member',
              createdAt: new Date().toISOString(),
            };
            await setDoc(userDocRef, newProfile, { merge: true });
            setUser(newProfile);
            localStorage.setItem(`role_${firebaseUser.uid}`, defaultFallbackRole);
            console.log("[AUTH] Created new Firestore profile:", newProfile);
            console.log("[AUTH] Dashboard route:", getDashboardRoute(defaultFallbackRole));
          }
          localStorage.removeItem('pending_registration_role');
        } catch (err: any) {
          console.error("[AUTH] Error loading profile from Firestore:", err);
          setAuthError("Your account was authenticated, but your application profile could not be loaded. Please try again or contact your administrator.");
          const fallbackRole = inferRoleFromEmail(firebaseUser.email);
          setUser({
            uid: firebaseUser.uid,
            email: firebaseUser.email || '',
            role: fallbackRole,
            displayName: firebaseUser.displayName || firebaseUser.email?.split('@')[0] || 'System User',
            createdAt: new Date().toISOString(),
          });
        } finally {
          setProfileLoading(false);
          setLoading(false);
        }
      } else {
        console.log("[AUTH] No Firebase user session.");
        setUser(null);
        setLoading(false);
        setProfileLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  const value = {
    user,
    loading,
    profileLoading,
    role: user ? user.role : null,
    isAuthenticated: !!user,
    authError,
    updateRole,
    updateUser,
    logout,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};
