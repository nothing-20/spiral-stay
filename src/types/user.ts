export type UserRole = 'owner' | 'operations' | 'customer' | 'waiter' | 'kitchen' | 'super_admin';

export interface UserProfile {
  uid: string;
  email: string;
  role: UserRole;
  displayName?: string;
  createdAt: string;
  hostelId?: string;
  hostelName?: string;
  tenantId?: string;
  status?: 'active' | 'disabled';
  inviteCode?: string;
  lastLogin?: string;
}

export interface StaffInvite {
  id: string;
  hostelId: string;
  email: string;
  role: 'operations';
  status: 'active' | 'redeemed' | 'revoked';
  createdAt: string;
  createdBy: string;
  createdByUid: string;
  redeemedAt?: string;
  redeemedByUid?: string;
}

export interface AuthState {
  user: UserProfile | null;
  loading: boolean;
  profileLoading: boolean;
  error: string | null;
}
