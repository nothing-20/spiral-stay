import { Permission } from "../constants/permissions";
import { CanonicalSaasRole } from "./user";

export type BankTransferStatus = "PendingVerification" | "Verified" | "Rejected";

export interface BankTransferRecord {
  id: string;
  hostelId: string;
  studentId: string;
  studentName: string;
  invoiceId?: string;
  invoiceNumber?: string;
  billingPeriod: string;
  amount: number;
  utrNumber: string;
  utrNormalized: string;
  transferDate: string; // YYYY-MM-DD
  bankName?: string;
  proofUrl?: string;
  proofStoragePath?: string;
  status: BankTransferStatus;
  manualVerificationRequired: true;
  verificationSource: "manual_bank_transfer";
  verifiedBy?: string;
  verifiedByUid?: string;
  verifiedAt?: string;
  verificationNotes?: string;
  rejectionReason?: string;
  paymentId?: string;
  transactionId?: string;
  walletCreditTxId?: string;
  receiptNumber?: string;
  submittedBy: string;
  submittedByUid?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LateFeePolicy {
  id: string; // "lateFeePolicy"
  hostelId: string;
  enabled: boolean;
  dueDayOfMonth: number;
  graceDays: number;
  feeType: "fixed" | "percentage";
  feeValue: number; // INR if fixed, % (0..100) if percentage
  frequency: "once_per_period" | "daily" | "weekly";
  maxCapPerPeriod: number;
  exemptStudentIds: string[];
  exemptPeriods: string[]; // YYYY-MM
  updatedAt: string;
  updatedBy: string;
}

export interface LateFeeChargeRecord {
  id: string; // Deterministic: LF-{invoiceId}-{cycleKey}
  hostelId: string;
  invoiceId: string;
  invoiceNumber: string;
  studentId: string;
  studentName: string;
  periodKey: string;
  cycleKey: string; // YYYY-MM for once_per_period, YYYY-MM-DD for daily, YYYY-Wxx for weekly
  amount: number;
  reason: string;
  status: "Applied" | "Reversed";
  appliedBy: string;
  createdAt: string;
  reversedBy?: string;
  reversedAt?: string;
  reversalReason?: string;
}

export type WalletEntryType =
  | "Deposit"
  | "ApplyToRent"
  | "AdjustmentCredit"
  | "AdjustmentDebit"
  | "RefundDebit"
  | "Withdrawal";

export interface WalletLedgerEntry {
  id: string;
  hostelId: string;
  studentId: string;
  studentName: string;
  type: WalletEntryType;
  direction: "Credit" | "Debit";
  amount: number;
  invoiceId?: string;
  invoiceNumber?: string;
  receiptNumber: string;
  referenceNumber?: string;
  notes?: string;
  clientRequestId?: string;
  createdBy: string;
  createdByUid?: string;
  createdAt: string;
}

export interface WalletRefundRequest {
  id: string;
  hostelId: string;
  studentId: string;
  studentName: string;
  amount: number;
  reason: string;
  status: "Pending" | "Approved" | "Rejected" | "Paid";
  requestedBy: string;
  reviewedBy?: string;
  reviewedAt?: string;
  receiptNumber?: string;
  walletDebitTxId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface RolePermissionMatrixConfig {
  id: string; // "roleMatrix"
  hostelId: string;
  /** Configurable permissions editable by Org Owner / Org Admin (never super_admin or protected perms). */
  roleOverrides: Partial<Record<CanonicalSaasRole, Permission[]>>;
  propertyScopedManagers: Record<string, string[]>;
  updatedAt: string;
  updatedBy: string;
}

export interface PaymentReceiptData {
  receiptNumber: string;
  receiptType:
    | "Rent Payment"
    | "Bank Transfer"
    | "Advance Deposit"
    | "Advance Adjustment"
    | "Refund"
    | "Salary Slip";
  hostelName: string;
  hostelAddress?: string;
  hostelContact?: string;
  hostelGst?: string;
  tenantName: string;
  tenantId: string;
  roomBed?: string;
  paymentDate: string;
  amount: number;
  paymentMethod: string;
  transactionReference: string;
  billingPeriod: string;
  verificationLabel: string;
  breakdown: Array<{ label: string; amount: number }>;
  notes?: string;
}
