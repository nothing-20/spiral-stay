import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { computeUnifiedFinanceSummary } from "../src/utils/financeWorkspace";
import { financeService } from "../src/services/financeService";
import { invoiceService } from "../src/services/invoiceService";
import { bankTransferService } from "../src/services/bankTransferService";
import { walletService } from "../src/services/walletService";
import { studentService } from "../src/services/studentService";
import { propertyService } from "../src/services/propertyService";
import { getPermissionsForRole } from "../src/constants/permissions";
import { UserProfile } from "../src/types/user";

const rootDir = process.cwd();

function resetFinanceWorkspaceData() {
  localStorage.clear();
  localStorage.setItem(
    "hostelos_db_organisations",
    JSON.stringify([
      {
        id: "ORG-1",
        name: "Spiral Org 1",
        ownerUid: "u-owner",
        ownerName: "Owner",
        email: "owner@example.com",
        defaultCurrency: "INR",
        defaultLanguage: "en",
        propertyIds: ["H-101"],
        dpdpRetentionDays: 1095,
        createdAt: "2026-07-01T00:00:00Z",
        updatedAt: "2026-07-01T00:00:00Z",
      },
    ])
  );
  localStorage.setItem(
    "hostelos_db_hostels",
    JSON.stringify([
      {
        id: "H-101",
        organisationId: "ORG-1",
        name: "Spiral Residency H-101",
        address: "Plot 1",
        contact: "+91 9000000001",
        owner: "Owner",
        timezone: "IST",
      },
    ])
  );
}

test("UX-5 Finance Overview handles empty data safely and strictly excludes SaaS subscription billing", () => {
  localStorage.clear();
  localStorage.setItem("hostelos_db_transactions", JSON.stringify([]));
  localStorage.setItem("hostelos_db_expenses", JSON.stringify([]));
  localStorage.setItem("hostelos_db_ledgers", JSON.stringify([]));
  localStorage.setItem("hostelos_db_invoices", JSON.stringify([]));
  localStorage.setItem("hostelos_db_bank_transfers", JSON.stringify([]));
  localStorage.setItem("hostelos_db_wallet_txs", JSON.stringify([]));
  // Inject a paid Spiral Stay SaaS invoice in storage — must NEVER leak into Hostel Finance summary
  localStorage.setItem(
    "hostelos_db_saas_invoices",
    JSON.stringify([
      {
        id: "SINV-PAID-99",
        invoiceNumber: "SAAS-99",
        organisationId: "ORG-1",
        subscriptionId: "SUB-1",
        planId: "plan_pro",
        planName: "Growth",
        billingInterval: "monthly",
        amount: 4999,
        currency: "INR",
        status: "Paid",
        issuedAt: new Date().toISOString(),
      },
    ])
  );

  const summary = computeUnifiedFinanceSummary({
    propertyId: "ALL",
    datePreset: "month",
  });
  assert.equal(summary.billingDomain, "hostel_resident_finances");
  assert.equal(summary.totalRentCollected, 0);
  assert.equal(summary.expensesTotal, 0);
  assert.equal(summary.netIncome, 0);
  assert.equal(summary.monthlyIncome, 0);
  assert.equal(Number.isNaN(summary.netIncome), false);
});

test("UX-5 computes collections, invoices, UTR verification, expense approval RBAC, and wallet reconciliation cleanly", async () => {
  resetFinanceWorkspaceData();
  const b1 = propertyService.addBuilding({
    hostelId: "H-101",
    name: "Block A",
    code: "BA",
    floorsCount: 1,
    status: "active",
  });
  const f1 = propertyService.addFloor({
    buildingId: b1.id,
    floorNumber: 1,
    name: "1st Floor",
    status: "active",
  });
  const r1 = propertyService.addRoom({
    floorId: f1.id,
    roomNumber: "105",
    roomType: "Single",
    capacity: 1,
    rent: 10000,
    attachedBathroom: true,
    ac: true,
    status: "active",
  });
  const bed = propertyService.getBeds().find((b) => b.roomId === r1.id)!;

  const stu = await studentService.admitStudentAtomic({
    name: "Vikram Nair",
    phone: "+91 9899900011",
    email: "vikram@example.com",
    dob: "2002-01-10",
    gender: "Male",
    parentName: "Suresh",
    parentPhone: "+91 9899900012",
    parentRelation: "Father",
    propertyId: "H-101",
    buildingId: b1.id,
    roomId: r1.id,
    bedId: bed.id,
    rentPlanId: "RP-1",
    depositPaid: 5000,
    outstandingBalance: 10000,
    aadhaarUploaded: true,
    collegeIdUploaded: true,
    agreementUploaded: true,
    stage: "Active Resident",
    status: "Active",
  });

  // Ledger setup for idempotent payment + invoice creation
  const periodKey = new Date().toISOString().slice(0, 7);
  await financeService.recordPayment({
    studentId: stu.id,
    amount: 4000,
    mode: "Cash",
    category: "Monthly Rent",
    createdBy: "Accountant",
    clientRequestId: "UX5-IDEMP-1",
  });
  // Replaying same clientRequestId must return identical transaction without double-crediting
  await financeService.recordPayment({
    studentId: stu.id,
    amount: 4000,
    mode: "Cash",
    category: "Monthly Rent",
    createdBy: "Accountant",
    clientRequestId: "UX5-IDEMP-1",
  });

  const paidMonthTxs = financeService
    .getTransactions()
    .filter((t) => t.studentId === stu.id && t.category === "Monthly Rent" && t.type === "Credit");
  assert.equal(paidMonthTxs.length, 1);

  const inv = await invoiceService.createCustomInvoice({
    studentId: stu.id,
    kind: "Monthly Rent",
    amount: 10000,
    label: `Rent ${periodKey}`,
    dueDate: "2020-01-05", // in the past -> overdue
    periodKey,
    operator: "Accountant",
  });

  // Submit UTR transfer exceeding invoice -> verifies invoice + puts excess into wallet
  const btr = await bankTransferService.submitTransfer({
    studentId: stu.id,
    invoiceId: inv.id,
    billingPeriod: periodKey,
    amount: 11500,
    utrNumber: "UTRUX512345",
    transferDate: new Date().toISOString().split("T")[0],
    submittedBy: stu.name,
  });

  // Staff cannot verify transfer
  await assert.rejects(
    () => bankTransferService.verifyTransfer(btr.id, "Staff", "staff"),
    /Accountant|Owner/
  );
  // Accountant verifies transfer -> credits invoice & excess 1500 into reconciled wallet
  await bankTransferService.verifyTransfer(btr.id, "Finance Accountant", "accountant");
  assert.equal(walletService.getReconciledBalance(stu.id), 1500);

  // Receptionist expense submission enters PendingApproval; Receptionist cannot approve; Accountant approves
  const pendingExp = await financeService.addExpense({
    title: "Water Pump Repair",
    category: "Maintenance",
    amount: 2200,
    paymentMode: "Cash",
    expenseDate: new Date().toISOString().split("T")[0],
    recordedBy: "Receptionist",
    actorRole: "receptionist",
  });
  assert.equal(pendingExp.approvalStatus, "PendingApproval");

  await assert.rejects(
    () => financeService.approveExpense(pendingExp.id, "Approved", "Receptionist", "receptionist"),
    /Owner|Accountant/
  );
  const approvedExp = await financeService.approveExpense(
    pendingExp.id,
    "Approved",
    "Finance Accountant",
    "accountant"
  );
  assert.equal(approvedExp.approvalStatus, "Approved");

  // Overview summary aggregates all hostel rent & expense entries accurately
  const ownerUser: UserProfile = {
    uid: "u-owner",
    email: "owner@example.com",
    role: "org_owner",
    organisationId: "ORG-1",
    hostelId: "H-101",
    createdAt: "2026-07-01T00:00:00Z",
  };
  const postSummary = computeUnifiedFinanceSummary({
    propertyId: "H-101",
    datePreset: "month",
    user: ownerUser,
  });
  assert.equal(postSummary.advanceWalletLiabilities, 1500);
  assert.ok(postSummary.expensesTotal >= 2200);
  assert.ok(postSummary.monthlyIncome >= 14000);
});

test("UX-5 enforces RBAC separation for Accountant, Receptionist & Staff + SaaS billing boundary in UI", () => {
  const accPerms = getPermissionsForRole("accountant");
  assert.equal(accPerms.includes("read:finance"), true);
  assert.equal(accPerms.includes("manage:finance"), true);
  assert.equal(accPerms.includes("approve:expenses"), true);
  assert.equal(accPerms.includes("manage:system"), false);
  assert.equal(accPerms.includes("manage:organisation"), false);
  assert.equal(accPerms.includes("write:operations"), false);

  const recPerms = getPermissionsForRole("receptionist");
  assert.equal(recPerms.includes("manage:finance"), false);
  assert.equal(recPerms.includes("approve:expenses"), false);

  const staffPerms = getPermissionsForRole("staff");
  assert.equal(staffPerms.includes("read:finance"), false);
  assert.equal(staffPerms.includes("write:finance"), false);

  const finSrc = readFileSync(path.join(rootDir, "src", "pages", "FinanceConsole.tsx"), "utf8");
  for (const sectionTitle of [
    "Overview",
    "Rent & Invoices",
    "Collections & Payments",
    "Expenses & Approvals",
    "Wallet & Ledger",
    "Financial Reports",
  ]) {
    assert.ok(finSrc.includes(sectionTitle), `Missing UX-5 section '${sectionTitle}'`);
  }
  assert.ok(finSrc.includes("canManageFinance"));
  assert.ok(finSrc.includes("md:hidden"));
  assert.ok(finSrc.includes("hidden md:block"));

  const settingsSrc = readFileSync(path.join(rootDir, "src", "pages", "SystemSettings.tsx"), "utf8");
  assert.ok(settingsSrc.includes("Spiral Stay SaaS Subscription (Platform Account)"));
  assert.ok(settingsSrc.includes("Separate from resident rent collections"));
});
