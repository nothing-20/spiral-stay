export type TransactionType =
  | "Monthly Rent"
  | "Security Deposit"
  | "Deposit Refund"
  | "Utility Charge"
  | "Food Charge"
  | "Penalty"
  | "Discount"
  | "Miscellaneous Charge"
  | "Expense Allocation"
  | "Manual Adjustment";

export type PaymentStatus = "Pending" | "Cleared" | "Failed";

export interface Transaction {
  id: string; // e.g. "TXN-83921"
  ledgerId: string;
  studentId: string;
  studentName: string;
  amount: number;
  type: "Debit" | "Credit"; // Debit increases balance/dues, Credit reduces balance/dues
  category: TransactionType;
  status: PaymentStatus;
  mode?: string;
  timestamp: string;
  createdBy: string;
  createdByUid?: string;
  clientRequestId?: string;
  invoiceId?: string;
  referenceNumber?: string;
  verificationSource?: "manual" | "manual_cash" | "manual_upi_verified" | "gateway_webhook";
  gatewayVerified?: boolean;
  gatewayProvider?: "razorpay" | "cashfree";
  gatewayOrderId?: string;
  gatewayPaymentId?: string;
  webhookVerifiedAt?: string;
  workflowRef?: string;
  eventRef?: string;
  notes?: string;
}

export interface StudentLedger {
  id: string; // e.g. "LDG-9021"
  studentId: string;
  studentName: string;
  openingBalance: number;
  currentBalance: number; // running dues outstanding (Debit total - Credit total)
  status: "Active" | "Closed";
  lastTransactionId?: string;
  createdAt: string;
  closedAt?: string;
}

export interface Receipt {
  receiptNumber: string; // e.g. "REC-93821"
  studentName: string;
  studentId: string;
  roomBed: string;
  amount: number;
  paymentMethod: string; // "Cash", "UPI", "Bank Transfer"
  timestamp: string;
  operator: string;
}

export interface HostelExpense {
  id: string; // e.g. "EXP-83921"
  title: string;
  category: string;
  amount: number;
  paymentMode: "Cash" | "UPI" | "Bank Transfer" | "Card";
  vendorName?: string;
  notes?: string;
  expenseDate: string; // YYYY-MM-DD
  recordedBy: string;
  recordedByUid?: string;
  receiptRef?: string;
  attachmentUrl?: string;
  attachmentPath?: string;
  approvalStatus?: "Approved" | "PendingApproval" | "Rejected";
  paymentStatus?: "Paid" | "Unpaid";
  approvedBy?: string;
  approvedAt?: string;
  rejectionReason?: string;
  recurringScheduleId?: string;
  periodKey?: string;
  createdAt: string;
}

export interface RecurringExpenseSchedule {
  id: string;
  hostelId?: string;
  title: string;
  category: string;
  amount: number;
  paymentMode: "Cash" | "UPI" | "Bank Transfer" | "Card";
  vendorName?: string;
  frequency: "Monthly" | "Quarterly" | "Yearly";
  dayOfMonth: number;
  lastRunPeriod?: string;
  nextDueDate: string;
  active: boolean;
  notes?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface FinanceDashboardMetrics {
  todayCollections: number;
  pendingRent: number;
  monthlyRevenue: number;
  securityDepositsHeld: number;
  outstandingBalance: number;
}
