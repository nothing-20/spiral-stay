export type CanonicalSaasRole =
  | 'super_admin'
  | 'org_owner'
  | 'org_admin'
  | 'property_manager'
  | 'accountant'
  | 'receptionist'
  | 'staff'
  | 'tenant';

export type LegacyAliasRole =
  | 'owner'
  | 'operations'
  | 'customer'
  | 'waiter'
  | 'kitchen';

export type UserRole = CanonicalSaasRole | LegacyAliasRole;

export const ROLE_LABELS: Record<UserRole, string> = {
  super_admin: 'Platform Super Admin',
  org_owner: 'Organisation Owner',
  owner: 'Organisation Owner',
  org_admin: 'Organisation Admin',
  property_manager: 'Property Manager',
  operations: 'Property Manager / Ops',
  accountant: 'Accountant',
  receptionist: 'Receptionist',
  staff: 'Staff',
  kitchen: 'Kitchen Staff',
  waiter: 'Facility Staff',
  tenant: 'Tenant / Resident',
  customer: 'Tenant / Resident',
};

export function normalizeCanonicalRole(role?: string | null): CanonicalSaasRole {
  switch (role) {
    case 'super_admin':
      return 'super_admin';
    case 'org_owner':
    case 'owner':
      return 'org_owner';
    case 'org_admin':
      return 'org_admin';
    case 'property_manager':
    case 'operations':
      return 'property_manager';
    case 'accountant':
      return 'accountant';
    case 'receptionist':
      return 'receptionist';
    case 'staff':
    case 'kitchen':
    case 'waiter':
      return 'staff';
    case 'tenant':
    case 'customer':
      return 'tenant';
    default:
      return 'receptionist';
  }
}

export interface UserProfile {
  uid: string;
  email: string;
  role: UserRole;
  displayName?: string;
  createdAt: string;
  organisationId?: string;
  hostelId?: string;
  hostelName?: string;
  assignedPropertyIds?: string[];
  linkedStudentId?: string;
  tenantId?: string;
  status?: 'active' | 'disabled';
  inviteCode?: string;
  lastLogin?: string;
  phone?: string;
  jobTitle?: string;
  joinedAt?: string;
  shift?: string;
  dpdpConsentGivenAt?: string;
}

export interface StaffProfileRecord {
  id: string;
  uid?: string;
  displayName: string;
  email: string;
  phone?: string;
  role: UserRole;
  jobTitle: string;
  shift: string;
  joinedAt: string;
  status: 'active' | 'disabled';
  hostelId?: string;
  organisationId?: string;
  notes?: string;
}

export interface StaffInvite {
  id: string;
  organisationId?: string;
  hostelId: string;
  hostelName?: string;
  email: string;
  role:
    | 'org_admin'
    | 'property_manager'
    | 'accountant'
    | 'receptionist'
    | 'staff'
    | 'kitchen'
    | 'waiter'
    | 'operations'
    | 'tenant'
    | 'customer';
  linkedStudentId?: string;
  status: 'active' | 'redeemed' | 'revoked';
  expiresAt?: string;
  expiresAtMs?: number;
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
