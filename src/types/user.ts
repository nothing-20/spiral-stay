export type UserRole = 'owner' | 'operations' | 'customer' | 'waiter' | 'kitchen' | 'super_admin';

export interface UserProfile {
  uid: string;
  email: string;
  role: UserRole;
  displayName?: string;
  createdAt: string;
  hostelId?: string; // Optional links for multi-tenancy in future modules
  tenantId?: string;
}

export interface AuthState {
  user: UserProfile | null;
  loading: boolean;
  profileLoading: boolean;
  error: string | null;
}
