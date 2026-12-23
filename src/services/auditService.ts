import { cloudSyncService, COLLECTION_CACHE_MAP } from "./cloudSyncService";

export type AuditAction =
  | "RentCollected"
  | "ManualAdjustment"
  | "BillingRun"
  | "LateFeeApplied"
  | "LedgerClosed"
  | "StudentAdmitted"
  | "StudentArchived"
  | "StudentTransferred"
  | "StudentDeleted"
  | "DocumentUploaded"
  | "DocumentVerified"
  | "DocumentDeleted"
  | "DocumentArchived"
  | "DocumentVersionReplaced"
  | "PropertyUpdated"
  | "SettingsUpdated"
  | "StaffInvited"
  | "StaffUpdated"
  | "BackupExported"
  | "BackupRestored"
  | "LocalDataMigrated"
  | "ExpenseRecorded"
  | "ExpenseDeleted"
  | "ComplaintCreated"
  | "ComplaintUpdated"
  | "ComplaintResolved"
  | "ResidentUpdated"
  | "InvoiceGenerated"
  | "InvoiceUpdated"
  | "InvoiceCancelled"
  | "PaymentLinkCreated"
  | "PaymentLinkRevoked"
  | "PaymentRecorded"
  | "PaymentGatewayVerified"
  | "RefundProcessed"
  | "PromiseRecorded"
  | "PromiseUpdated"
  | "ReminderDispatched"
  | "PaymentSettingsUpdated"
  | "OrganisationUpdated"
  | "SaasSubscriptionActivated"
  | "PropertySwitched"
  | "BedReserved"
  | "ReservationCancelled"
  | "VisitorCheckedIn"
  | "VisitorCheckedOut"
  | "MealPlanUpdated"
  | "AssetUpdated"
  | "ExpenseApproved"
  | "RecurringExpenseRun"
  | "AttendanceMarked"
  | "PayrollDisbursed"
  | "TaskUpdated"
  | "AnnouncementPublished"
  | "BankTransferSubmitted"
  | "BankTransferVerified"
  | "BankTransferRejected"
  | "LateFeeCharged"
  | "LateFeeReversed"
  | "WalletDeposited"
  | "WalletAppliedToRent"
  | "WalletAdjusted"
  | "WalletRefundApproved"
  | "RoleMatrixUpdated"
  | "ReceiptGenerated";

export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  module:
    | "finance"
    | "student"
    | "property"
    | "documents"
    | "settings"
    | "staff"
    | "backup"
    | "migration"
    | "maintenance"
    | "payments"
    | "organisation"
    | "visitors"
    | "meals"
    | "assets"
    | "payroll"
    | "notifications"
    | "wallet"
    | "rbac";
  entityId: string;
  summary: string;
  actorUid: string;
  actorName: string;
  timestamp: string;
  metadata?: Record<string, unknown>;
}

const AUDIT_KEY = COLLECTION_CACHE_MAP.auditLogs;

export const auditService = {
  getAuditLogs(): AuditLogEntry[] {
    try {
      const raw = localStorage.getItem(AUDIT_KEY);
      return raw ? (JSON.parse(raw) as AuditLogEntry[]) : [];
    } catch {
      return [];
    }
  },

  recordAudit(
    entry: Omit<AuditLogEntry, "id" | "timestamp" | "actorUid" | "actorName"> & {
      actorUid?: string;
      actorName?: string;
    }
  ): AuditLogEntry {
    const newEntry: AuditLogEntry = {
      ...entry,
      id: `AUD-${Date.now()}-${Math.floor(Math.random() * 900) + 100}`,
      actorUid: entry.actorUid || cloudSyncService.getActorUid() || "local-operator",
      actorName: entry.actorName || "System Operator",
      timestamp: new Date().toISOString(),
    };

    const current = auditService.getAuditLogs();
    const updated = [newEntry, ...current].slice(0, 500);
    localStorage.setItem(AUDIT_KEY, JSON.stringify(updated));

    void cloudSyncService.persistDoc("auditLogs", newEntry.id, { ...newEntry });
    return newEntry;
  },
};
