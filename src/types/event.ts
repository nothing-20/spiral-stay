export type HostelEventType =
  | "StudentAdmitted"
  | "StudentArchived"
  | "StudentTransferred"
  | "RoomCreated"
  | "BedOccupied"
  | "BedReleased"
  | "RentGenerated"
  | "RentCollected"
  | "ExpenseRecorded"
  | "InventoryPurchased"
  | "InventoryLowStock"
  | "ComplaintCreated"
  | "ComplaintUpdated"
  | "ComplaintResolved"
  // Maintenance events
  | "MaintenanceRequested"
  | "MaintenanceCompleted"
  // Visitor events
  | "VisitorCheckedIn"
  | "VisitorCheckedOut"
  // Financial ledger & Smart Payments events
  | "LedgerCreated"
  | "DepositCollected"
  | "DepositRefunded"
  | "LateFeeApplied"
  | "LedgerClosed"
  | "OrganisationUpdated"
  | "PropertySwitched"
  | "BedReserved"
  | "ReservationCancelled"
  // Phase B Daily Ops events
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
  | "LateFeeCharged"
  | "LateFeeReversed"
  | "WalletDeposited"
  | "WalletAppliedToRent"
  | "WalletRefundApproved"
  | "RoleMatrixUpdated"
  | "InvoiceGenerated"
  | "PaymentLinkCreated"
  | "PaymentVerified"
  | "RefundProcessed"
  | "PromiseRecorded"
  | "ReminderDispatched"
  // Kitchen & Inventory events
  | "PurchaseCompleted"
  | "InventoryConsumed"
  | "WasteRecorded"
  | "LowStockDetected"
  | "SupplierAdded"
  // Document events
  | "DocumentUploaded"
  | "DocumentVerified"
  // SOP & Customization events
  | "SOPStarted"
  | "CustomizationCreated"
  | "CustomizationUpdated"
  | "CustomizationDeleted";

export interface HostelEvent {
  id: string;
  eventType: HostelEventType;
  timestamp: string;
  user: string;
  module: string; // e.g. "student", "finance", "property", "inventory", "sop"
  entityId: string; // e.g. tenant ID, room ID, bed ID, txn ID, sopInstance ID
  payloadSummary: string; // descriptive summaries
  payload: Record<string, unknown>; // raw data dict
  status: "Success" | "Failed";
}

export type EventCallback = (event: HostelEvent) => void | Promise<void>;
